import { AIOrchestrator } from '../src/engine/orchestrator/AIOrchestrator';
import { useMemoryStore } from '../src/state/useMemoryStore';
import { useVoiceSessionStore } from '../src/state/useVoiceSessionStore';

describe('AIOrchestrator Offline Intelligence Loop', () => {
  beforeEach(() => {
    useVoiceSessionStore.getState().resetSession();
    useMemoryStore.getState().clearAll();
  });

  it('initializes in IDLE state', () => {
    const status = useVoiceSessionStore.getState().status;
    expect(status).toBe('IDLE');
  });

  it('processes memory recall intent correctly', async () => {
    useMemoryStore.getState().addMemory('Office gate code is 4821', 'personal_fact');
    const orchestrator = new AIOrchestrator();

    await orchestrator.processUtterance('What is my gate code?');
    const response = useVoiceSessionStore.getState().streamingResponse;
    expect(response).toContain('4821');
  });

  it('extracts alarm tool calling intent correctly', async () => {
    const orchestrator = new AIOrchestrator();
    await orchestrator.processUtterance('Set an alarm for 6:30 AM');
    const invocations = useVoiceSessionStore.getState().recentToolInvocations;

    expect(invocations.length).toBeGreaterThan(0);
    expect(invocations[0].toolName).toBe('set_alarm');
  });
});
