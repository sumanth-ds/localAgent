import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  ContactResolutionEngine,
  maskPhoneNumber,
} from '../src/engine/contacts/ContactResolutionEngine';
import { useAgentActionStore } from '../src/state/useAgentActionStore';
import { useDeviceToggleStore } from '../src/state/useDeviceToggleStore';
import { useVoiceSessionStore } from '../src/state/useVoiceSessionStore';
import { PhoneHandler } from '../src/engine/agent/handlers/PhoneHandler';
import { SMSHandler } from '../src/engine/agent/handlers/SMSHandler';
import { SystemAppHandler } from '../src/engine/agent/handlers/SystemAppHandler';
import { YouTubeHandler } from '../src/engine/agent/handlers/YouTubeHandler';
import { MusicHandler } from '../src/engine/agent/handlers/MusicHandler';
import { AIOrchestrator } from '../src/engine/orchestrator/AIOrchestrator';
import {
  DeviceToggleService,
  type IDeviceToolsContract,
} from '../src/features/voice/services/DeviceToggleService';
import ExpoAgentTools from '../modules/expo-agent-tools/src';
import type { AgentActionPayload } from '../src/types/agentControl';

const originalExecuteTool = (ExpoAgentTools as any).executeTool;

describe('Phase 1-4: Unified Action Lifecycle, Contact Disambiguation & Hardware Sync', () => {
  beforeEach(() => {
    useAgentActionStore.setState({
      pendingAction: null,
      pendingActionExecutor: null,
      activeAction: null,
      actionHistory: [],
      inFlightActionIds: {},
    });
    useDeviceToggleStore.setState({ activeToggle: null });
    useVoiceSessionStore.getState().resetSession();
  });

  afterEach(() => {
    (ExpoAgentTools as any).executeTool = originalExecuteTool;
    DeviceToggleService.resetInstanceForTesting(null);
  });

  it('masks phone numbers while preserving distinguishing last 4 digits', () => {
    assert.equal(maskPhoneNumber('+919876543210'), '+91 ••••••3210');
    assert.equal(maskPhoneNumber('9876541234'), '••••••1234');
  });

  it('flags ambiguity for multiple contacts or multiple numbers under one contact', async () => {
    (ExpoAgentTools as any).executeTool = async (tool: string) => {
      if (tool === 'search_smart_contact') {
        return JSON.stringify({
          status: 'success',
          contacts: [
            {
              name: 'Rahul',
              phone: '+919876543210',
              contactId: 1,
              lookupKey: 'k1',
              phoneType: 'Mobile',
              matchType: 'exact',
              score: 1000,
            },
            {
              name: 'Rahul',
              phone: '+919811112222',
              contactId: 1,
              lookupKey: 'k1',
              phoneType: 'Work',
              matchType: 'exact',
              score: 1000,
            },
            {
              name: 'Rahul Sharma',
              phone: '+919833334444',
              contactId: 2,
              lookupKey: 'k2',
              phoneType: 'Mobile',
              matchType: 'prefix',
              score: 900,
            },
          ],
        });
      }
      return JSON.stringify({ status: 'success' });
    };

    const res = await ContactResolutionEngine.getInstance().resolveForAction('Rahul');
    assert.equal(res.status, 'ambiguous');
    assert.equal(res.candidates.length, 3);
    assert.equal(res.candidates[0].phoneType, 'Mobile');
    assert.equal(res.candidates[1].phoneType, 'Work');
    assert.equal(res.candidates[1].maskedPhone, '+91 ••••••2222');
  });

  it('matches spoken selection by ordinal, phone type, digits, or name', () => {
    const candidates = [
      {
        id: '1',
        name: 'Rahul',
        phone: '+919876543210',
        maskedPhone: '+91 ••••••3210',
        phoneType: 'Mobile',
      },
      {
        id: '2',
        name: 'Rahul',
        phone: '+919811112222',
        maskedPhone: '+91 ••••••2222',
        phoneType: 'Work',
      },
      {
        id: '3',
        name: 'Rahul Sharma',
        phone: '+919833334444',
        maskedPhone: '+91 ••••••4444',
        phoneType: 'Home',
      },
    ];
    const engine = ContactResolutionEngine.getInstance();
    assert.equal(engine.matchSpokenSelection('the second one', candidates)?.id, '2');
    assert.equal(engine.matchSpokenSelection('office number', candidates)?.id, '2');
    assert.equal(engine.matchSpokenSelection('4444', candidates)?.id, '3');
    assert.equal(engine.matchSpokenSelection('Rahul Sharma', candidates)?.id, '3');
  });

  it('PhoneHandler never blindly picks matches[0] when ambiguous', async () => {
    let callExecuted = false;
    (ExpoAgentTools as any).executeTool = async (tool: string) => {
      if (tool === 'search_smart_contact') {
        return JSON.stringify({
          status: 'success',
          contacts: [
            { name: 'Rahul', phone: '9876543210', phoneType: 'Mobile', matchType: 'exact', score: 1000 },
            { name: 'Rahul', phone: '9811112222', phoneType: 'Work', matchType: 'exact', score: 1000 },
          ],
        });
      }
      if (tool === 'direct_call_with_speaker') {
        callExecuted = true;
      }
      return JSON.stringify({ status: 'success' });
    };

    const handler = new PhoneHandler();
    const res = await handler.handle('call', { contact: 'Rahul' });
    assert.equal(callExecuted, false);
    assert.equal(res.success, false);
    assert.equal(res.needsSelection, true);
    assert.equal(res.candidates?.length, 2);
  });

  it('SMSHandler fails honestly when contact name is not found', async () => {
    (ExpoAgentTools as any).executeTool = async (tool: string) => {
      if (tool === 'search_smart_contact') {
        return JSON.stringify({ status: 'success', contacts: [] });
      }
      return JSON.stringify({ status: 'success' });
    };

    const handler = new SMSHandler();
    const res = await handler.handle('send_message', { contact: 'Nonexistent Person', message: 'Hi' });
    assert.equal(res.success, false);
    assert.equal(res.errorCode, 'CONTACT_NOT_FOUND');
  });

  it('tracks HANDED_OFF vs VERIFIED_COMPLETED and prevents duplicate in-flight execution', async () => {
    let execCount = 0;
    const action: AgentActionPayload = {
      id: 'act-handoff-1',
      app: 'phone',
      action: 'call',
      title: 'Phone · Call',
      details: { contact: 'Mom', phone: '+919876543210' },
      riskLevel: 'high',
      securityTier: 3,
      state: 'CONFIRMATION_REQUIRED',
      requiresConfirmation: true,
      createdAt: Date.now(),
    };

    const slowExecutor = async () => {
      execCount += 1;
      await new Promise((r) => setTimeout(r, 30));
      return {
        success: true,
        handedOff: true,
        handedOffApp: 'Phone Dialer',
        message: 'Dialer opened.',
      };
    };

    useAgentActionStore.getState().setPendingAction(action, slowExecutor);
    const [r1, r2] = await Promise.all([
      useAgentActionStore.getState().executePendingAction(action.id),
      useAgentActionStore.getState().executePendingAction(action.id),
    ]);

    assert.equal(execCount, 1);
    assert.equal(r1, true);
    assert.equal(r2, false);
    const active = useAgentActionStore.getState().activeAction;
    assert.equal(active?.state, 'HANDED_OFF');
    assert.equal(active?.evidenceLevel, 'HANDED_OFF');
    assert.equal(active?.handedOffApp, 'Phone Dialer');
  });

  it('SystemAppHandler does not update useDeviceToggleStore if toggle_torch fails', async () => {
    (ExpoAgentTools as any).executeTool = async (tool: string) => {
      if (tool === 'toggle_torch') {
        return JSON.stringify({ status: 'error', message: 'Camera flash busy' });
      }
      return JSON.stringify({ status: 'success' });
    };

    const res = await new SystemAppHandler().handle('torch', { enabled: true });
    assert.equal(res.success, false);
    assert.equal(res.evidenceLevel, 'FAILED');
    assert.equal(useDeviceToggleStore.getState().activeToggle, null);
  });

  it('DeviceToggleService queries initial torch state and subscribes to hardware events', async () => {
    let listenerRef: ((event: Record<string, unknown>) => void) | null = null;
    const mockTools: IDeviceToolsContract = {
      executeTool: async (toolName: string) => {
        if (toolName === 'get_torch_state') {
          return JSON.stringify({ status: 'success', torchEnabled: true, known: true });
        }
        return JSON.stringify({ status: 'success' });
      },
      addListener: (_eventName, listener) => {
        listenerRef = listener;
        return { remove: () => { listenerRef = null; } };
      },
    };

    const service = new DeviceToggleService(mockTools);
    const initial = await service.queryTorchState();
    assert.equal(initial, true);

    const observed: boolean[] = [];
    const unsub = service.subscribeToHardwareChanges((_id, enabled) => observed.push(enabled));
    assert.ok(listenerRef);
    (listenerRef as (e: Record<string, unknown>) => void)({ torchEnabled: false });
    assert.deepEqual(observed, [false]);
    unsub();
  });

  it('YouTubeHandler and MusicHandler do not report fake success on unsupported controls', async () => {
    const ytRes = await new YouTubeHandler().handle('play', { ordinal: 'first' });
    assert.equal(ytRes.success, false);
    assert.equal(ytRes.evidenceLevel, 'FAILED');

    const musicPause = await new MusicHandler().handle('pause', {});
    assert.equal(musicPause.success, false);
    assert.equal(musicPause.evidenceLevel, 'FAILED');
  });

  it('AIOrchestrator records ToolInvocationRecord consistently for Chat and Voice turns', async () => {
    (ExpoAgentTools as any).executeTool = async (tool: string) => {
      if (tool === 'toggle_torch') {
        return JSON.stringify({ status: 'success', torchEnabled: true });
      }
      return JSON.stringify({ status: 'success' });
    };

    const orchestrator = AIOrchestrator.getInstance();
    await orchestrator.processUtterance('turn on the flashlight', true, false, undefined, {
      turnSource: 'chat',
    });
    await orchestrator.processUtterance('turn off the flashlight', true, false, undefined, {
      turnSource: 'voice',
      manageVoiceSessionState: false,
    });

    const invocations = useVoiceSessionStore.getState().recentToolInvocations;
    assert.equal(invocations.length, 2);
    assert.equal(invocations[0].toolName, 'system.torch');
    assert.equal(invocations[1].toolName, 'system.torch');
  });
});
