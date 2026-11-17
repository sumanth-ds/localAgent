import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  OverlayCoordinatorService,
  type VoiceServiceContract,
  type IUtteranceProcessor,
} from '../src/features/voice/services/OverlayCoordinatorService';
import { useBiometricAuthStore } from '../src/state/useBiometricAuthStore';

class MockVoiceService implements VoiceServiceContract {
  public listeners: Record<string, ((data: any) => void)[]> = {};
  public responses: string[] = [];
  public invocationPayload: { invoked: boolean; transcript?: string } | null = null;
  public removeCallCount = 0;

  addListener(event: string, listener: (data: any) => void) {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(listener);
    return {
      remove: () => {
        this.removeCallCount++;
        this.listeners[event] = this.listeners[event]?.filter((l) => l !== listener) || [];
      },
    };
  }

  async sendOverlayResponse(response: string) {
    this.responses.push(response);
    return true;
  }

  consumeAssistantInvocation() {
    return this.invocationPayload || { invoked: false, transcript: '' };
  }

  emit(event: string, data: any) {
    const list = this.listeners[event] || [];
    for (const l of list) {
      l(data);
    }
  }
}

class MockOrchestrator implements IUtteranceProcessor {
  public receivedQueries: string[] = [];
  public returnResponse = 'AI overlay response';
  public shouldThrow = false;
  public delayMs = 0;

  async processUtterance(query: string, requireSummary: boolean, requireAudio: boolean): Promise<string> {
    this.receivedQueries.push(query);
    if (this.delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    }
    if (this.shouldThrow) {
      throw new Error('LLM model inference crash');
    }
    return this.returnResponse;
  }
}

describe('OverlayCoordinatorService Architecture & Lifecycle', () => {
  let mockVoiceService: MockVoiceService;
  let mockOrchestrator: MockOrchestrator;
  let service: OverlayCoordinatorService;

  beforeEach(() => {
    mockVoiceService = new MockVoiceService();
    mockOrchestrator = new MockOrchestrator();
    service = new OverlayCoordinatorService(mockOrchestrator, mockVoiceService);
    OverlayCoordinatorService.resetInstanceForTesting(service);
    useBiometricAuthStore.setState({ isLocked: false, isConfigured: false });
  });

  afterEach(() => {
    service.stop();
    OverlayCoordinatorService.resetInstanceForTesting(null);
    useBiometricAuthStore.setState({ isLocked: false, isConfigured: false });
  });

  it('provides a singleton instance via getInstance()', () => {
    const s1 = OverlayCoordinatorService.getInstance();
    const s2 = OverlayCoordinatorService.getInstance();
    assert.equal(s1, s2);
  });

  it('subscribes to onOverlayQuery upon start()', () => {
    assert.equal(service.getIsRunning(), false);
    service.start();
    assert.equal(service.getIsRunning(), true);
    assert.equal(mockVoiceService.listeners['onOverlayQuery']?.length, 1);
  });

  it('start() is idempotent and does not create duplicate listeners', () => {
    service.start();
    service.start();
    assert.equal(mockVoiceService.listeners['onOverlayQuery']?.length, 1);
  });

  it('stop() unsubscribes from onOverlayQuery and resets running state', () => {
    service.start();
    assert.equal(service.getIsRunning(), true);
    service.stop();
    assert.equal(service.getIsRunning(), false);
    assert.equal(mockVoiceService.removeCallCount, 1);
  });

  it('stop() is idempotent when called repeatedly', () => {
    service.stop();
    service.stop();
    assert.equal(service.getIsRunning(), false);
  });

  it('discards non-string, null, or empty/whitespace queries without calling orchestrator', async () => {
    service.start();
    mockVoiceService.emit('onOverlayQuery', { query: null });
    mockVoiceService.emit('onOverlayQuery', { query: undefined });
    mockVoiceService.emit('onOverlayQuery', { query: '' });
    mockVoiceService.emit('onOverlayQuery', { query: '    ' });
    mockVoiceService.emit('onOverlayQuery', {});

    // Allow any microtasks to resolve
    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.equal(mockOrchestrator.receivedQueries.length, 0);
    assert.equal(mockVoiceService.responses.length, 0);
  });

  it('blocks inference and responds with biometric warning when app is locked', async () => {
    useBiometricAuthStore.setState({ isLocked: true });
    service.start();

    mockVoiceService.emit('onOverlayQuery', { query: 'What is my secret schedule?' });
    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.equal(mockOrchestrator.receivedQueries.length, 0);
    assert.equal(mockVoiceService.responses.length, 1);
    assert.ok(mockVoiceService.responses[0].includes('locked with biometric security'));
  });

  it('executes orchestrator inference and sends response for valid query when unlocked', async () => {
    mockOrchestrator.returnResponse = 'Turn on flashlight done';
    service.start();

    mockVoiceService.emit('onOverlayQuery', { query: '  Turn on the flashlight  ' });
    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.equal(mockOrchestrator.receivedQueries.length, 1);
    assert.equal(mockOrchestrator.receivedQueries[0], 'Turn on the flashlight');
    assert.equal(mockVoiceService.responses.length, 1);
    assert.equal(mockVoiceService.responses[0], 'Turn on flashlight done');
    assert.equal(service.getIsProcessing(), false);
  });

  it('prevents concurrent inference turns and sends busy notice if second query arrives during processing', async () => {
    mockOrchestrator.delayMs = 50;
    service.start();

    // First query starts async inference
    mockVoiceService.emit('onOverlayQuery', { query: 'First heavy query' });

    // Second query arrives while first is still in progress
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(service.getIsProcessing(), true);
    mockVoiceService.emit('onOverlayQuery', { query: 'Second concurrent query' });

    // Wait for all to finish
    await new Promise((resolve) => setTimeout(resolve, 80));

    assert.equal(mockOrchestrator.receivedQueries.length, 1);
    assert.equal(mockOrchestrator.receivedQueries[0], 'First heavy query');
    assert.equal(mockVoiceService.responses.length, 2);
    assert.ok(mockVoiceService.responses[0].includes('busy processing another request'));
    assert.equal(mockVoiceService.responses[1], 'AI overlay response');
    assert.equal(service.getIsProcessing(), false);
  });

  it('catches orchestrator inference errors and sends polite fallback response', async () => {
    mockOrchestrator.shouldThrow = true;
    service.start();

    mockVoiceService.emit('onOverlayQuery', { query: 'Trigger crash query' });
    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.equal(mockOrchestrator.receivedQueries.length, 1);
    assert.equal(mockVoiceService.responses.length, 1);
    assert.ok(mockVoiceService.responses[0].includes('Sorry, could not process that request.'));
    assert.equal(service.getIsProcessing(), false);
  });

  it('consumeAssistantInvocation delegates safely to voice service', () => {
    mockVoiceService.invocationPayload = { invoked: true, transcript: 'Open settings' };
    const result = service.consumeAssistantInvocation();
    assert.deepEqual(result, { invoked: true, transcript: 'Open settings' });
  });

  it('addAssistantInvocationListener registers callback and returns removable subscription', () => {
    let fired = 0;
    const sub = service.addAssistantInvocationListener(() => {
      fired++;
    });
    assert.equal(mockVoiceService.listeners['onAssistantInvocation']?.length, 1);

    mockVoiceService.emit('onAssistantInvocation', {});
    assert.equal(fired, 1);

    sub.remove();
    assert.equal(mockVoiceService.listeners['onAssistantInvocation']?.length, 0);
  });
});
