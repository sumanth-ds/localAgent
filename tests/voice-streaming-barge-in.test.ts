// Set up test runtime globals
(global as any).__DEV__ = true;

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import { VoiceSessionController } from '../src/engine/voice/VoiceSessionController';
import { ResponseController } from '../src/engine/voice/modular';
import { useVoiceSessionStore } from '../src/state/useVoiceSessionStore';

interface FakeStreamingTts {
  enqueued: string[];
  finishPlayback: () => void;
  beginStreamingSpeech: (onDone?: () => void) => Promise<void>;
  enqueueStreamingSpeech: (sentence: string) => void;
  finishStreamingSpeech: () => void;
  cancelStreamingSpeech: () => void;
  speak: (text: string, onDone?: () => void) => Promise<void>;
  stop: () => Promise<void>;
}

function createFakeStreamingTts(): FakeStreamingTts {
  let onDone: (() => void) | undefined;
  const enqueued: string[] = [];

  return {
    enqueued,
    finishPlayback: () => onDone?.(),
    beginStreamingSpeech: async (done?: () => void) => {
      onDone = done;
      enqueued.length = 0;
    },
    enqueueStreamingSpeech: (sentence: string) => {
      enqueued.push(sentence);
      // Mirrors LocalTTSEngine.pumpStreamingSpeech publishing each sentence.
      useVoiceSessionStore.getState().setCurrentSpokenSentence(sentence);
    },
    finishStreamingSpeech: () => {},
    cancelStreamingSpeech: () => {
      enqueued.length = 0;
      useVoiceSessionStore.getState().setCurrentSpokenSentence('');
    },
    speak: async (_text: string, done?: () => void) => done?.(),
    stop: async () => {},
  };
}

describe('Voice streaming playback & barge-in', () => {
  let controller: VoiceSessionController;
  let tts: FakeStreamingTts;

  beforeEach(() => {
    useVoiceSessionStore.getState().resetSession();
    ResponseController.getInstance().clear();
    controller = VoiceSessionController.getInstance();
    controller.dispatch({ type: 'END_SESSION' });
    tts = createFakeStreamingTts();
    (controller as any).tts = tts;
  });

  afterEach(async () => {
    await controller.endSession();
    controller.setUtteranceProcessor(async () => '');
  });

  it('speaks the response one sentence at a time and shows the active sentence', async () => {
    controller.dispatch({ type: 'START_SESSION', sessionId: 'sess-stream' });
    controller.dispatch({ type: 'FINAL_TRANSCRIPT', text: 'Tell me three things', requestId: 'req-stream' });

    await controller.handleResponseReady(
      'First sentence here. Second sentence follows! Third one is short?',
      'req-stream'
    );

    assert.equal(controller.getState().status, 'speaking');
    assert.deepEqual(tts.enqueued, [
      'First sentence here.',
      'Second sentence follows!',
      'Third one is short?',
    ]);
    assert.equal(
      useVoiceSessionStore.getState().currentSpokenSentence,
      'Third one is short?',
      'Only the active sentence should be published to the UI'
    );
  });

  it('tap-to-interrupt while speaking stops TTS and processes the new question', async () => {
    controller.dispatch({ type: 'START_SESSION', sessionId: 'sess-barge-final' });
    controller.dispatch({ type: 'FINAL_TRANSCRIPT', text: 'Tell me a story', requestId: 'req-story' });
    await controller.handleResponseReady('Once upon a time in a faraway galaxy. It was very quiet.', 'req-story');

    // Half-duplex: a recognition transcript arriving during speaking is ignored
    let echoProcessed = false;
    await controller.handleFinalTranscript('Actually, what time is it?', async () => {
      echoProcessed = true;
      return 'Should not happen';
    });
    assert.equal(echoProcessed, false, 'Transcript during speaking must be ignored');

    // Tap-to-interrupt stops TTS and transitions to listening so the new question can be processed
    await controller.interruptAssistant('user_action');
    assert.equal(controller.getState().status, 'listening');

    let processedTranscript = '';
    await controller.handleFinalTranscript('Actually, what time is it?', async (text) => {
      processedTranscript = text;
      return 'It is seven PM.';
    });

    assert.equal(processedTranscript, 'Actually, what time is it?', 'New question must be processed after tap-to-interrupt');
    assert.equal(controller.getState().status, 'speaking', 'Assistant answers the new question');
    assert.deepEqual(tts.enqueued, ['It is seven PM.'], 'Old sentence queue must be replaced');
    assert.equal(useVoiceSessionStore.getState().currentSpokenSentence, 'It is seven PM.');
  });

  it('speaker bleed during playback is ignored instead of interrupting the answer', async () => {
    controller.dispatch({ type: 'START_SESSION', sessionId: 'sess-echo' });
    controller.dispatch({ type: 'FINAL_TRANSCRIPT', text: 'Schedule it', requestId: 'req-echo' });
    await controller.handleResponseReady(
      'Your appointment is scheduled for tomorrow at two PM.',
      'req-echo'
    );

    let processed = false;
    await controller.handleFinalTranscript(
      'your appointment is scheduled for tomorrow',
      async () => {
        processed = true;
        return 'Should not happen.';
      }
    );

    assert.equal(processed, false, 'Echo must not start a new turn');
    assert.equal(controller.getState().status, 'speaking', 'Playback must continue through echo');
    assert.equal(tts.enqueued.length, 1, 'Original answer must not be replaced');
  });

  it('finishing playback clears the active sentence and opens the follow-up window', async () => {
    controller.dispatch({ type: 'START_SESSION', sessionId: 'sess-follow' });
    controller.dispatch({ type: 'FINAL_TRANSCRIPT', text: 'Hello', requestId: 'req-follow' });
    await controller.handleResponseReady('Hello there.', 'req-follow');

    assert.equal(useVoiceSessionStore.getState().currentSpokenSentence, 'Hello there.');

    tts.finishPlayback();

    assert.equal(controller.getState().status, 'follow_up');
    assert.equal(
      useVoiceSessionStore.getState().currentSpokenSentence,
      '',
      'Stale sentence must not linger after playback'
    );
  });

  it('starts speaking on the first streamed phrase before generation finishes', async () => {
    controller.dispatch({ type: 'START_SESSION', sessionId: 'sess-early' });

    let finishTurn!: () => void;
    const task = controller.handleFinalTranscript(
      'Tell me about batteries',
      (_text, _signal, onChunk) => {
        onChunk('Batteries store chemical energy. ');
        return new Promise<string>((resolve) => {
          finishTurn = () => {
            onChunk('They power devices.');
            resolve('Batteries store chemical energy. They power devices.');
          };
        });
      }
    );

    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.equal(
      controller.getState().status,
      'speaking',
      'TTS must begin before the full response resolves'
    );
    assert.deepEqual(tts.enqueued, ['Batteries store chemical energy.']);

    finishTurn();
    await task;

    assert.equal(controller.getState().status, 'speaking');
    assert.equal(
      useVoiceSessionStore.getState().streamingResponse,
      'Batteries store chemical energy. They power devices.',
      'The UI must reveal the full answer once generation completes'
    );
    assert.deepEqual(
      tts.enqueued,
      ['Batteries store chemical energy.', 'They power devices.'],
      'The final response must not restart playback from the beginning'
    );
  });
});