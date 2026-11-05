import test, { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { SkillRegistry } from '../src/engine/skills/SkillRegistry';
import { MeetingNotesSkill } from '../src/engine/skills/MeetingNotesSkill';
import { CalendarSkill } from '../src/engine/skills/CalendarSkill';
import { PhoneSkill } from '../src/engine/skills/PhoneSkill';
import { SMSSkill } from '../src/engine/skills/SMSSkill';
import { NotificationSkill } from '../src/engine/skills/NotificationSkill';
import { AgentOrchestratorSkill } from '../src/engine/skills/AgentOrchestratorSkill';
import { DeviceCommandsSkill } from '../src/engine/skills/DeviceCommandsSkill';
import { CalculatorSkill } from '../src/engine/skills/CalculatorSkill';
import { useNotesStore } from '../src/state/useNotesStore';
import { useTasksStore } from '../src/state/useTasksStore';
import { SKILL_CATEGORY_META, type SkillSubGroupId } from '../src/presentation/screens/skills/types';

describe('Skills Hub Integration & Fixed Skills Execution', () => {
  const confirmedContext = {
    sessionId: 'test-session',
    timestamp: Date.now(),
    isConfirmedByUser: true,
  };

  it('1. Meeting Notes: successfully structures transcripts and extracts action items', async () => {
    const skill = new MeetingNotesSkill();
    const result = await skill.execute(
      'structure',
      {
        title: 'Project Kickoff',
        transcript: 'We discussed architecture.\nDecision: use local models.\nAction item: create database schema\nAction item: design visualizer',
        autoCreateTasks: true,
      },
      confirmedContext
    );

    assert.equal(result.success, true);
    assert.match(result.message, /Project Kickoff/i);
    assert.ok(result.data.tasks.length > 0);

    const savedNotes = useNotesStore.getState().notes;
    assert.ok(savedNotes.some((n) => n.title === 'Project Kickoff'));
  });

  it('2. Calendar: prepares event with flexible time and date parameters', async () => {
    const skill = new CalendarSkill();
    const result = await skill.execute(
      'create',
      {
        title: 'Architecture Review',
        time: 'tomorrow at 3pm',
        location: 'Room A',
      },
      confirmedContext
    );

    assert.equal(result.success, true);
    assert.match(result.message, /Architecture Review/i);
    assert.equal(result.data.status, 'prepared');
  });

  it('3. Phone Call: executes direct dialer flow without confirmation failure when confirmed', async () => {
    const skill = new PhoneSkill();
    const result = await skill.execute(
      'call',
      {
        phoneNumber: '+14155552671',
      },
      confirmedContext
    );

    assert.equal(result.success, true);
    assert.ok(result.data.phoneNumber.includes('14155552671'));
  });

  it('4. SMS Message: prepares or sends SMS without confirmation failure when confirmed', async () => {
    const skill = new SMSSkill();
    const result = await skill.execute(
      'send',
      {
        phoneNumber: '+14155552671',
        message: 'Hello from local AI test!',
      },
      confirmedContext
    );

    assert.equal(result.success, true);
    assert.match(result.message, /14155552671/);
    assert.equal(result.data.message, 'Hello from local AI test!');
  });

  it('5. Notifications: posts notification and summarizes without opening OS settings', async () => {
    const skill = new NotificationSkill();

    // Test posting notification
    const postRes = await skill.execute(
      'post',
      {
        title: 'System Alert',
        body: 'Local battery test notification',
      },
      confirmedContext
    );
    assert.equal(postRes.success, true);
    assert.match(postRes.message, /System Alert/);

    // Test summarize without kicking to settings
    const sumRes = await skill.execute('summarize', {}, confirmedContext);
    assert.equal(sumRes.success, true);
    assert.ok(typeof sumRes.message === 'string');
  });

  it('6. AI Agent Orchestrator: executes multi-step workflow without schema error', async () => {
    const skill = new AgentOrchestratorSkill();
    const result = await skill.execute(
      'orchestrate',
      {
        workflow: 'Compute budget and record note',
        steps: [
          {
            id: 'step_1',
            skillId: 'calculator',
            action: 'calculate',
            params: { expression: '18% of 4500' },
            dependsOn: [],
          },
          {
            id: 'step_2',
            skillId: 'notes',
            action: 'create',
            params: { title: 'Budget Note', content: 'Calculation verified.' },
            dependsOn: ['step_1'],
          },
        ],
      },
      confirmedContext
    );

    assert.equal(result.success, true);
    assert.ok(result.data.stepResults.length === 2);
  });

  it('7. Device Commands: safely controls flashlight and battery status', async () => {
    const skill = new DeviceCommandsSkill();

    const torchRes = await skill.execute(
      'torch',
      { enabled: true },
      confirmedContext
    );
    assert.equal(torchRes.success, true);

    const battRes = await skill.execute('battery', {}, confirmedContext);
    assert.equal(battRes.success, true);
    assert.match(battRes.message, /battery/i);
  });

  it('8. Real Calculator: evaluates percentages, powers, and complex expressions safely', async () => {
    const skill = new CalculatorSkill();

    const pctRes = await skill.execute('calculate', { expression: '18% of 4500' });
    assert.equal(pctRes.success, true);
    assert.equal(pctRes.data.result, 810);

    const mathRes = await skill.execute('calculate', { expression: '(25 + 75) * 4' });
    assert.equal(mathRes.success, true);
    assert.equal(mathRes.data.result, 400);

    const powRes = await skill.execute('calculate', { expression: '2^8' });
    assert.equal(powRes.success, true);
    assert.equal(powRes.data.result, 256);
  });

  it('9. Skill Registry: all 19 registered skills have valid category mappings', () => {
    const registry = SkillRegistry.getInstance();
    const skills = registry.getAllSkills();
    assert.equal(skills.length, 19);

    const validCategories: SkillSubGroupId[] = [
      'productivity',
      'organization',
      'communication',
      'intelligence',
      'device',
      'utility',
    ];

    for (const s of skills) {
      assert.ok(
        validCategories.includes(s.category as SkillSubGroupId),
        `Skill ${s.id} category ${s.category} must be in valid categories`
      );
      assert.ok(SKILL_CATEGORY_META[s.category as SkillSubGroupId]);
    }
  });
});
