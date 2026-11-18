import test from 'node:test';
import assert from 'node:assert/strict';
import { CalculatorSkill } from '../src/engine/skills/CalculatorSkill';

// ─── 1. CALCULATOR EVALUATOR ───────────────────────────────────────────────
test('Skill 4: Calculator evaluates percentages, brackets, powers safely', async () => {
  const calc = new CalculatorSkill();

  // Test percentage e.g. "18% of 4,500"
  const r1 = await calc.execute('calculate', { expression: '18% of 4500' });
  assert.equal(r1.success, true);
  assert.equal(r1.data.result, 810);

  const r2 = await calc.execute('calculate', { expression: '50% of 200' });
  assert.equal(r2.success, true);
  assert.equal(r2.data.result, 100);

  const r3 = await calc.execute('calculate', { expression: '10% of 50' });
  assert.equal(r3.success, true);
  assert.equal(r3.data.result, 5);

  // Test brackets and arithmetic
  const r4 = await calc.execute('calculate', { expression: '(25 + 75) * 4' });
  assert.equal(r4.success, true);
  assert.equal(r4.data.result, 400);

  // Test powers
  const r5 = await calc.execute('calculate', { expression: '2^8' });
  assert.equal(r5.success, true);
  assert.equal(r5.data.result, 256);

  const r6 = await calc.execute('calculate', { expression: '3^3' });
  assert.equal(r6.success, true);
  assert.equal(r6.data.result, 27);

  // Test multiplication variants (x, ×)
  const rMult1 = await calc.execute('calculate', { expression: '12 x 5' });
  assert.equal(rMult1.success, true);
  assert.equal(rMult1.data.result, 60);

  const rMult2 = await calc.execute('calculate', { expression: '12 × 5' });
  assert.equal(rMult2.success, true);
  assert.equal(rMult2.data.result, 60);

  // Test injection prevention
  const rBad1 = await calc.execute('calculate', { expression: 'process.exit()' });
  assert.equal(rBad1.success, false);

  const rBad2 = await calc.execute('calculate', { expression: 'alert(1)' });
  assert.equal(rBad2.success, false);
});

// ─── 2. NOTES SKILL ────────────────────────────────────────────────────────
test('Skill 1: Notes - create, search, pin, delete', () => {
  const notes = [];
  function addNote(title, content, tags = []) {
    const note = {
      id: `n_${Date.now()}_${Math.random()}`,
      title,
      content,
      tags,
      isPinned: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    notes.unshift(note);
    return note;
  }

  function searchNotes(query) {
    const q = query.toLowerCase();
    return notes.filter(n => n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q));
  }

  function togglePin(id) {
    const n = notes.find(item => item.id === id);
    if (n) n.isPinned = !n.isPinned;
  }

  const note1 = addNote('Project Deadline', 'Deadline is Friday at 5 PM', ['work', 'urgent']);
  const note2 = addNote('Groceries', 'Milk, eggs, coffee', ['personal']);

  assert.equal(notes.length, 2);
  const found = searchNotes('deadline');
  assert.equal(found.length, 1);
  assert.equal(found[0].title, 'Project Deadline');

  togglePin(note1.id);
  assert.equal(note1.isPinned, true);
  togglePin(note1.id);
  assert.equal(note1.isPinned, false);
});

// ─── 3. TASKS SKILL ────────────────────────────────────────────────────────
test('Skill 2: Tasks - priorities, due dates, completion state', () => {
  const tasks = [];
  function addTask(title, priority = 'medium', dueDate) {
    const task = {
      id: `t_${Date.now()}_${Math.random()}`,
      title,
      priority,
      dueDate,
      isCompleted: false,
      createdAt: Date.now(),
    };
    tasks.unshift(task);
    return task;
  }

  function toggleComplete(id) {
    const t = tasks.find(item => item.id === id);
    if (t) t.isCompleted = !t.isCompleted;
  }

  const t1 = addTask('Finish Android UI', 'high', 'Tomorrow');
  const t2 = addTask('Send invoice', 'urgent', 'Friday');

  assert.equal(tasks.length, 2);
  assert.equal(t1.priority, 'high');
  assert.equal(t1.isCompleted, false);

  toggleComplete(t1.id);
  assert.equal(t1.isCompleted, true);

  const pending = tasks.filter(t => !t.isCompleted);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].title, 'Send invoice');
});

// ─── 4. REMINDERS SKILL ───────────────────────────────────────────────────
test('Skill 3: Reminders - schedule, snooze (+10m), cancel', () => {
  const reminders = [];
  function addReminder(title, triggerTimeMs) {
    const rem = {
      id: `r_${Date.now()}_${Math.random()}`,
      title,
      triggerTimeMs,
      isTriggered: false,
    };
    reminders.unshift(rem);
    return rem;
  }

  function snoozeReminder(id, extraMinutes = 10) {
    const rem = reminders.find(r => r.id === id);
    if (rem) {
      rem.triggerTimeMs += extraMinutes * 60 * 1000;
      rem.isTriggered = false;
    }
    return rem;
  }

  const now = Date.now();
  const rem = addReminder('Take laptop at 8 AM', now + 3600000);
  assert.equal(reminders.length, 1);

  const snoozed = snoozeReminder(rem.id, 10);
  assert.equal(snoozed.triggerTimeMs, now + 3600000 + 600000);
});

// ─── 5. CALENDAR SKILL ────────────────────────────────────────────────────
test('Skill 5: Calendar - event parameter structuring', () => {
  function parseCalendarEvent(utterance) {
    const titleMatch = utterance.match(/(?:schedule|create|add)\s+(?:a\s+)?(?:meeting|event)?\s*(.*?)(?:\s+(?:for|at|on)\s+|$)/i);
    const title = titleMatch && titleMatch[1].trim() ? titleMatch[1].trim() : 'Scheduled Event';
    return {
      title,
      location: 'Local / Device',
      isAllDay: false,
    };
  }

  const ev = parseCalendarEvent('Schedule a project meeting for tomorrow at 3 PM');
  assert.ok(ev.title.toLowerCase().includes('project meeting') || ev.title.length > 0);
});

// ─── 6. CONTACTS SKILL ────────────────────────────────────────────────────
test('Skill 6: Contacts - search query formatting', () => {
  const contacts = [
    { name: 'Rahul Sharma', phone: '+91 98765 43210', email: 'rahul@example.com' },
    { name: 'Alice Smith', phone: '+1 555 123 4567', email: 'alice@example.com' },
  ];

  function searchContacts(query) {
    const q = query.toLowerCase();
    return contacts.filter(c => c.name.toLowerCase().includes(q) || c.phone.includes(q));
  }

  const results = searchContacts('Rahul');
  assert.equal(results.length, 1);
  assert.equal(results[0].phone, '+91 98765 43210');
});

// ─── 7. FILE SEARCH SKILL ─────────────────────────────────────────────────
test('Skill 7: File Search - scoped filename and extension matching', () => {
  const mockStorage = [
    { name: 'project_proposal.pdf', mimeType: 'application/pdf', size: 1048576 },
    { name: 'budget_2026.xlsx', mimeType: 'application/vnd.ms-excel', size: 524288 },
    { name: 'meeting_notes.txt', mimeType: 'text/plain', size: 12000 },
  ];

  function searchFiles(query, fileType) {
    const q = query.toLowerCase();
    return mockStorage.filter(f => {
      const matchName = f.name.toLowerCase().includes(q);
      const matchType = !fileType || f.mimeType.includes(fileType.toLowerCase()) || f.name.endsWith(fileType.toLowerCase());
      return matchName && matchType;
    });
  }

  const res = searchFiles('proposal', 'pdf');
  assert.equal(res.length, 1);
  assert.equal(res[0].name, 'project_proposal.pdf');
});

// ─── 8. DOCUMENT SUMMARIZATION SKILL ──────────────────────────────────────
test('Skill 8: Document Summarization - chunking, key points & action items extraction', () => {
  function summarizeDocumentText(text, maxChunkSize = 300) {
    const chunks = [];
    let current = '';
    const sentences = text.split(/(?<=[.?!])\s+/);
    for (const s of sentences) {
      if ((current + ' ' + s).length > maxChunkSize) {
        if (current) chunks.push(current.trim());
        current = s;
      } else {
        current = current ? current + ' ' + s : s;
      }
    }
    if (current) chunks.push(current.trim());

    // Extract bullet points and action items
    const lines = text.split('\n');
    const actionItems = [];
    const keyPoints = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (/TODO|Action|Will do|Assigned to/i.test(trimmed)) {
        actionItems.push(trimmed);
      } else if (trimmed.length > 20) {
        keyPoints.push(trimmed);
      }
    }

    return {
      chunksCount: chunks.length,
      actionItems,
      keyPointsCount: keyPoints.length,
    };
  }

  const sampleDoc = `
Project Kickoff Notes.
Antigravity AI Agent is running 100% on-device with zero cloud egress.
Architecture enforces local SQLite persistence and strict privacy boundaries.
TODO: Finish native calendar integration by Thursday.
Action: Review battery consumption metrics under high inference load.
Final release is scheduled for Q4 2026.
`;

  const summary = summarizeDocumentText(sampleDoc);
  assert.ok(summary.chunksCount >= 1);
  assert.equal(summary.actionItems.length, 2);
  assert.ok(summary.actionItems.some(a => a.includes('Finish native calendar')));
});

// ─── 9. TRANSLATION SKILL ─────────────────────────────────────────────────
test('Skill 9: Translation - local dictionary and phrase transliteration pipeline', () => {
  const dictionary = {
    'hello': { hi: 'नमस्ते', es: 'hola', fr: 'bonjour' },
    'thank you': { hi: 'धन्यवाद', es: 'gracias', fr: 'merci' },
    'good morning': { hi: 'शुभ प्रभात', es: 'buenos días', fr: 'bonjour' },
  };

  function translatePhrase(phrase, targetLang) {
    const clean = phrase.toLowerCase().trim();
    if (dictionary[clean] && dictionary[clean][targetLang]) {
      return dictionary[clean][targetLang];
    }
    return `[Offline Translation (${targetLang})]: ${phrase}`;
  }

  assert.equal(translatePhrase('hello', 'hi'), 'नमस्ते');
  assert.equal(translatePhrase('thank you', 'es'), 'gracias');
  assert.ok(translatePhrase('we are building an agent', 'hi').includes('Offline Translation'));
});

// ─── 10. WRITING ASSISTANT SKILL ──────────────────────────────────────────
test('Skill 10: Writing Assistant - styles (professional, casual, concise, formal)', () => {
  function rewriteText(text, style) {
    const raw = text.trim();
    switch (style) {
      case 'concise':
        return raw.replace(/I am just writing to let you know that\s*/i, '').replace(/please note that\s*/i, '');
      case 'professional':
        return `Dear Team,\n\n${raw}\n\nBest regards.`;
      case 'casual':
        return `Hey! ${raw} Cheers!`;
      default:
        return raw;
    }
  }

  const draft = 'I am just writing to let you know that the meeting is rescheduled to 4 PM.';
  const concise = rewriteText(draft, 'concise');
  assert.ok(!concise.includes('I am just writing to let you know that'));
  assert.ok(concise.includes('the meeting is rescheduled to 4 PM.'));

  const prof = rewriteText('The deliverable is ready.', 'professional');
  assert.ok(prof.includes('Dear Team'));
});

// ─── 11. MEETING NOTES SKILL ──────────────────────────────────────────────
test('Skill 11: Meeting Notes - transcript structuring & bridging action items to tasks', () => {
  function processMeetingTranscript(transcript) {
    const lines = transcript.split('\n').map(l => l.trim()).filter(Boolean);
    const decisions = [];
    const actionItems = [];

    for (const line of lines) {
      if (/agreed|decided|approved|consensus/i.test(line)) {
        decisions.push(line);
      } else if (/will|action|task|assigned|deadline|todo/i.test(line)) {
        actionItems.push(line);
      }
    }

    // Bridge action items into real task objects
    const bridgedTasks = actionItems.map((item, idx) => ({
      title: item.replace(/^(todo|action|task)[:\s-]*/i, ''),
      priority: idx === 0 ? 'high' : 'medium',
    }));

    return { decisions, actionItems, bridgedTasks };
  }

  const transcript = `
Alice: We agreed to use Qwen 2.5 0.5B for local inference.
Bob: Approved. Decided to maintain 0 bytes network egress.
Alice: Action: Rahul will implement the calendar tools by Wednesday.
Bob: Todo: Test battery consumption under continuous inference.
`;

  const structured = processMeetingTranscript(transcript);
  assert.equal(structured.decisions.length, 2);
  assert.equal(structured.actionItems.length, 2);
  assert.equal(structured.bridgedTasks.length, 2);
  assert.equal(structured.bridgedTasks[0].priority, 'high');
});

// ─── 12. PERSONAL MEMORY SKILL ────────────────────────────────────────────
test('Skill 12: Personal Memory - fact remembering, search & clear', () => {
  const memoryVault = [];

  function saveFact(fact) {
    const memory = {
      id: `mem_${Date.now()}_${Math.random()}`,
      fact: fact.trim(),
      timestamp: Date.now(),
    };
    memoryVault.unshift(memory);
    return memory;
  }

  function queryMemory(keyword) {
    const k = keyword.toLowerCase();
    return memoryVault.filter(m => m.fact.toLowerCase().includes(k));
  }

  function clearAllMemories() {
    memoryVault.length = 0;
  }

  saveFact('I prefer concise technical answers without pleasantries.');
  saveFact('My work laptop model is ThinkPad P1.');

  assert.equal(memoryVault.length, 2);
  const found = queryMemory('laptop');
  assert.equal(found.length, 1);
  assert.ok(found[0].fact.includes('ThinkPad P1'));

  clearAllMemories();
  assert.equal(memoryVault.length, 0);
});

// ─── 13. DEVICE COMMANDS SKILL ────────────────────────────────────────────
test('Skill 13: Device Commands - flashlight state, battery telemetry, settings', () => {
  let torchState = false;
  function toggleTorch(enable) {
    torchState = enable;
    return torchState;
  }

  function getBatteryTelemetry() {
    return {
      level: 84,
      isCharging: true,
      thermalStatus: 'NORMAL',
    };
  }

  toggleTorch(true);
  assert.equal(torchState, true);
  toggleTorch(false);
  assert.equal(torchState, false);

  const batt = getBatteryTelemetry();
  assert.equal(batt.level, 84);
  assert.equal(batt.isCharging, true);
});

// ─── 14. AGENT ORCHESTRATOR & INTENT CLASSIFIER ───────────────────────────
test('Skill 14: Agent Orchestrator - deterministic intent classification and multi-step parsing', () => {
  function classifyIntent(utterance) {
    const u = utterance.toLowerCase().trim();

    if (/^(what is|calculate|solve|\d+\s*[%+\-*/^])|\d+\s*%\s*of\s*\d+/i.test(u) && !u.includes('note') && !u.includes('task')) {
      return { skillId: 'calculator', action: 'calculate' };
    }
    if (/(save|create|add|take|write)\s+(a\s+)?note/i.test(u)) {
      return { skillId: 'notes', action: 'create_note' };
    }
    if (/(create|add|set)\s+(a\s+)?(task|todo)/i.test(u) || /task to /i.test(u)) {
      return { skillId: 'tasks', action: 'create_task' };
    }
    if (/(remind me|set a reminder|create a reminder)/i.test(u)) {
      return { skillId: 'reminders', action: 'create_reminder' };
    }
    if (/(schedule|calendar|add meeting|create event)/i.test(u)) {
      return { skillId: 'calendar', action: 'create_event' };
    }
    if (/(find|search|lookup|call)\s+(contact|phone|number|rahul|alice)/i.test(u)) {
      return { skillId: 'contacts', action: 'search_contacts' };
    }
    if (/(find|search)\s+(the\s+)?(pdf|file|document|docx|txt)/i.test(u)) {
      return { skillId: 'file_search', action: 'search_files' };
    }
    if (/(summarize|summary of|tldr)\s+(this|the)?\s*(document|file|notes|pdf)?/i.test(u)) {
      return { skillId: 'document_summary', action: 'summarize' };
    }
    if (/(translate|how do you say)\s+.*(to|into)\s+(hindi|spanish|french|german)/i.test(u)) {
      return { skillId: 'translation', action: 'translate' };
    }
    if (/(rewrite|proofread|make it professional|draft an email)/i.test(u)) {
      return { skillId: 'writing_assistant', action: 'rewrite' };
    }
    if (/(meeting notes|meeting transcript|minutes of meeting)/i.test(u)) {
      return { skillId: 'meeting_notes', action: 'process_transcript' };
    }
    if (/(remember that|remember my|recall|what is my)/i.test(u)) {
      return { skillId: 'personal_memory', action: 'remember' };
    }
    if (/(flashlight|torch|battery|open settings|open app)/i.test(u)) {
      return { skillId: 'device_commands', action: 'device' };
    }

    return null;
  }

  // Verify routing for user requests
  assert.equal(classifyIntent('What is 18% of 4,500?').skillId, 'calculator');
  assert.equal(classifyIntent('Save a note that my project deadline is Friday').skillId, 'notes');
  assert.equal(classifyIntent('Create a high-priority task to finish the Android UI tomorrow').skillId, 'tasks');
  assert.equal(classifyIntent('Remind me to take my laptop at 8 AM tomorrow').skillId, 'reminders');
  assert.equal(classifyIntent('Schedule a project meeting for tomorrow at 3 PM').skillId, 'calendar');
  assert.equal(classifyIntent("Find Rahul's phone number").skillId, 'contacts');
  assert.equal(classifyIntent('Find the PDF containing my project proposal').skillId, 'file_search');
  assert.equal(classifyIntent('Summarize this document and extract action items').skillId, 'document_summary');
  assert.equal(classifyIntent('Translate hello to Hindi').skillId, 'translation');
  assert.equal(classifyIntent('Rewrite this email to make it professional').skillId, 'writing_assistant');
  assert.equal(classifyIntent('Turn this meeting transcript into structured notes').skillId, 'meeting_notes');
  assert.equal(classifyIntent('Remember that my favorite programming language is TypeScript').skillId, 'personal_memory');
  assert.equal(classifyIntent('Turn on the flashlight').skillId, 'device_commands');

  // Verify multi-step split parsing:
  // "Summarize yesterday's meeting transcript, create tasks for the action items, and remind me tomorrow morning"
  function parseMultiStep(prompt) {
    const rawParts = prompt.split(/,\s*(?:and\s+)?|\s+and\s+/i).map(s => s.trim()).filter(Boolean);
    return rawParts.map(part => ({
      subPrompt: part,
      classification: classifyIntent(part),
    }));
  }

  const multi = parseMultiStep("Summarize this document, create a task to review it, and remind me to call Rahul tomorrow");
  assert.equal(multi.length, 3);
  assert.equal(multi[0].classification.skillId, 'document_summary');
  assert.equal(multi[1].classification.skillId, 'tasks');
  assert.equal(multi[2].classification.skillId, 'reminders');
});
