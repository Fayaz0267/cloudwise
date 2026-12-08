import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createEmptyRequirementSpec,
  normalizeRequirementSpec,
  mergeRequirementSpecs,
  acceptCurrentInterpretation,
  chooseNextDiscoveryQuestion,
  assessDiscoveryReadiness,
  buildArchitectureRequirementBrief
} from '../src/requirement-discovery.mjs';

const completeRaw = {
  problem: 'Citizens need to submit and follow complaints.',
  targetUsers: ['Citizens'],
  capabilities: ['Submit complaints', 'Track complaint status'],
  workflows: ['A citizen submits a complaint and follows status updates.'],
  dataDecision: 'Store complaint details and status history.',
  securityDecision: 'Citizens sign in and only see their own complaints.',
  fieldStatus: {
    problem: 'confirmed', targetUsers: 'confirmed', capabilities: 'confirmed',
    workflows: 'confirmed', dataDecision: 'confirmed', securityDecision: 'confirmed'
  },
  evidence: {
    problem: 'citizens need to submit and follow complaints',
    targetUsers: 'citizens',
    capabilities: 'submit complaints and track complaint status',
    workflows: 'a citizen submits a complaint and follows status updates',
    dataDecision: 'store complaint details and status history',
    securityDecision: 'citizens sign in and only see their own complaints'
  }
};

test('new discovery specification starts empty and cannot pass the gate', () => {
  const spec = createEmptyRequirementSpec();
  assert.equal(assessDiscoveryReadiness(spec).ready, false);
  assert.equal(assessDiscoveryReadiness(spec).missingFields.length, 6);
});

test('readiness requires confirmed evidence for all critical requirement fields', () => {
  const users = Object.values(completeRaw.evidence);
  const spec = normalizeRequirementSpec(completeRaw, users);
  assert.equal(assessDiscoveryReadiness(spec).ready, true);
});

test('model output cannot mark a field confirmed without a matching user quote', () => {
  const spec = normalizeRequirementSpec(completeRaw, ['I want an app for citizens.']);
  assert.equal(spec.fieldStatus.problem, 'inferred');
  assert.equal(assessDiscoveryReadiness(spec).ready, false);
});

test('unconfirmed optional assumptions do not count as confirmed requirements', () => {
  const users = Object.values(completeRaw.evidence);
  const spec = normalizeRequirementSpec({ ...completeRaw, scale: 'Prototype traffic', fieldStatus: { ...completeRaw.fieldStatus, scale: 'assumed' } }, users);
  assert.equal(assessDiscoveryReadiness(spec).ready, true);
  assert.match(buildArchitectureRequirementBrief(spec), /unconfirmedContext/);
});

test('architecture brief refuses incomplete specifications', () => {
  assert.throws(() => buildArchitectureRequirementBrief(createEmptyRequirementSpec()), /not ready/i);
});


test('verbatim evidence validation tolerates punctuation and line-break differences', () => {
  const raw = {
    problem: 'Citizens need access to constitutional rules.',
    fieldStatus: { problem: 'confirmed' },
    evidence: { problem: 'citizens need access to constitutional rules' }
  };
  const spec = normalizeRequirementSpec(raw, ['Citizens need access to constitutional rules!']);
  assert.equal(spec.fieldStatus.problem, 'confirmed');
});

test('a later model turn cannot erase an earlier confirmed requirement', () => {
  const previous = normalizeRequirementSpec(completeRaw, Object.values(completeRaw.evidence));
  const candidate = {
    problem: '', targetUsers: [], capabilities: [], workflows: [], dataDecision: '', securityDecision: '',
    fieldStatus: {}, evidence: {}
  };
  const merged = mergeRequirementSpecs(previous, candidate, Object.values(completeRaw.evidence));
  assert.equal(merged.fieldStatus.problem, 'confirmed');
  assert.equal(merged.problem, completeRaw.problem);
  assert.equal(merged.fieldStatus.securityDecision, 'confirmed');
});

test('a user who says to proceed accepts populated coach interpretations without mislabelling them as directly confirmed', () => {
  const proposal = {
    problem: 'Inform citizens about constitutional rules.',
    targetUsers: ['Citizens'],
    capabilities: ['Browse domains', 'View rules for a selected domain'],
    workflows: ['A citizen signs in, selects a domain and reads its rules.'],
    dataDecision: 'Store user accounts and the rules catalogue.',
    securityDecision: 'Use account sign-in and protect authenticated account details.',
    fieldStatus: Object.fromEntries(['problem', 'targetUsers', 'capabilities', 'workflows', 'dataDecision', 'securityDecision'].map(field => [field, 'inferred']))
  };
  const message = 'nothing more u juss start building';
  const spec = acceptCurrentInterpretation(proposal, message, [message]);
  const readiness = assessDiscoveryReadiness(spec);
  assert.equal(readiness.ready, true);
  assert.equal(readiness.confirmedFields, 0);
  assert.equal(readiness.resolvedFields, 6);
  assert.equal(spec.fieldStatus.problem, 'assumed');
  assert.ok(spec.acceptedAssumptions.includes('problem'));
  const brief = JSON.parse(buildArchitectureRequirementBrief(spec));
  assert.ok(brief.userAcceptedAssumptions.problem);
  const persisted = normalizeRequirementSpec(spec, [message]);
  assert.equal(assessDiscoveryReadiness(persisted).ready, true, 'approval must survive the later /api/design normalization pass');
  assert.ok(JSON.parse(buildArchitectureRequirementBrief(persisted)).userAcceptedAssumptions.securityDecision);
});

test('proceed with no data/security proposal applies conservative defaults instead of repeating the same question', () => {
  const message = 'nothing more u juss start building';
  const spec = acceptCurrentInterpretation(createEmptyRequirementSpec(), message, [message]);
  assert.match(spec.dataDecision, /data-minimizing defaults/i);
  assert.match(spec.securityDecision, /managed authentication/i);
  assert.ok(spec.acceptedAssumptions.includes('dataDecision'));
  assert.ok(spec.acceptedAssumptions.includes('securityDecision'));
  assert.equal(assessDiscoveryReadiness(spec).ready, false, 'the coach must not invent the core product purpose or capabilities');
});

test('accepted assumption markers are discarded unless their approval text exists in user messages', () => {
  const message = 'go ahead';
  const accepted = acceptCurrentInterpretation({
    ...completeRaw,
    fieldStatus: { ...completeRaw.fieldStatus, securityDecision: 'assumed' },
    evidence: { ...completeRaw.evidence, securityDecision: '' },
    acceptedAssumptions: ['securityDecision'],
    acceptedAssumptionEvidence: message
  }, message, [message]);
  assert.equal(accepted.acceptedAssumptionEvidence, message);
  const untrusted = normalizeRequirementSpec({ ...accepted, acceptedAssumptionEvidence: 'go ahead' }, ['different user reply']);
  assert.deepEqual(untrusted.acceptedAssumptions, []);
});


test('the coach replaces a repeated resolved security question with the next actual gap', () => {
  const question = chooseNextDiscoveryQuestion({
    ready: false,
    missingFields: ['workflows']
  }, 'Can you tell me about the specific security measures you want?');
  assert.match(question, /who creates or updates these records/i);
});

test('the coach stops asking questions when all critical fields are resolved', () => {
  assert.equal(chooseNextDiscoveryQuestion({ ready: true, missingFields: [] }, 'What about security?'), '');
});


test('a newly verified correction is shown as confirmed rather than an old accepted assumption', () => {
  const message = 'go ahead';
  const accepted = acceptCurrentInterpretation({
    problem: 'A citizen information app.',
    fieldStatus: { problem: 'inferred' }
  }, message, [message]);
  const correctionMessage = 'The app informs citizens about constitutional rules.';
  const corrected = mergeRequirementSpecs(accepted, {
    problem: 'The app informs citizens about constitutional rules.',
    fieldStatus: { problem: 'confirmed' },
    evidence: { problem: 'The app informs citizens about constitutional rules' }
  }, [message, correctionMessage]);
  assert.equal(corrected.fieldStatus.problem, 'confirmed');
  assert.equal(corrected.acceptedAssumptions.includes('problem'), false);
});


test('partial model updates change only included fields and preserve earlier confirmed requirements', () => {
  const previous = normalizeRequirementSpec(completeRaw, Object.values(completeRaw.evidence));
  const updatedCapabilityQuote = 'add a public directory of constitutional domains';
  const merged = mergeRequirementSpecs(previous, {
    capabilities: ['Browse a public directory of constitutional domains'],
    fieldStatus: { capabilities: 'confirmed' },
    evidence: { capabilities: updatedCapabilityQuote }
  }, [...Object.values(completeRaw.evidence), updatedCapabilityQuote]);

  assert.equal(merged.problem, completeRaw.problem);
  assert.equal(merged.fieldStatus.problem, 'confirmed');
  assert.equal(merged.dataDecision, completeRaw.dataDecision);
  assert.equal(merged.fieldStatus.securityDecision, 'confirmed');
  assert.ok(merged.capabilities.includes('Submit complaints'));
  assert.ok(merged.capabilities.includes('Track complaint status'));
  assert.ok(merged.capabilities.includes('Browse a public directory of constitutional domains'));
  assert.equal(merged.fieldStatus.capabilities, 'confirmed');
});

test('an explicit full-list correction replaces an earlier confirmed array instead of merging', () => {
  const previous = normalizeRequirementSpec(completeRaw, Object.values(completeRaw.evidence));
  const correction = 'Only track complaint status; do not include complaint submission.';
  const merged = mergeRequirementSpecs(previous, {
    capabilities: ['Track complaint status'],
    replaceFields: ['capabilities'],
    fieldStatus: { capabilities: 'confirmed' },
    evidence: { capabilities: correction }
  }, [...Object.values(completeRaw.evidence), correction]);
  assert.deepEqual(merged.capabilities, ['Track complaint status']);
});

test('extracts the audience, scale and requested educational features from the first idea message', async () => {
  const {
    extractExplicitRequirementsFromMessages,
    buildDiscoveryAcknowledgement
  } = await import('../src/requirement-discovery.mjs');
  const first = 'i wanna build a app for educational purpose for 2000 students where every person can login and look at their progress, attendance and fees';
  const spec = normalizeRequirementSpec(extractExplicitRequirementsFromMessages([first]), [first]);
  const readiness = assessDiscoveryReadiness(spec);

  assert.deepEqual(spec.targetUsers, ['Students']);
  assert.match(spec.scale, /2000 students/i);
  assert.ok(spec.capabilities.some(item => /academic progress/i.test(item)));
  assert.ok(spec.capabilities.some(item => /attendance/i.test(item)));
  assert.ok(spec.capabilities.some(item => /fee/i.test(item)));
  assert.equal(spec.fieldStatus.targetUsers, 'confirmed');
  assert.equal(spec.fieldStatus.capabilities, 'confirmed');
  assert.equal(readiness.missingFields.includes('targetUsers'), false);
  assert.equal(readiness.missingFields.includes('capabilities'), false);
  assert.equal(readiness.missingFields.includes('workflows'), false);
  assert.equal(readiness.missingFields.includes('dataDecision'), true, 'viewing records does not establish who supplies or updates them');
  assert.equal(readiness.missingFields.includes('securityDecision'), false);
  assert.equal(chooseNextDiscoveryQuestion(readiness, 'Who will use this product?'),
    'What problem should this product solve, or what outcome should it help people achieve?');

  const acknowledgement = buildDiscoveryAcknowledgement(spec, readiness);
  assert.doesNotMatch(acknowledgement, /\?/);
  assert.match(acknowledgement, /Students/i);
  assert.match(acknowledgement, /attendance/i);
});

test('a later problem clarification preserves known users/features and asks only about the missing record source', async () => {
  const {
    extractExplicitRequirementsFromMessages,
    buildDiscoveryAcknowledgement
  } = await import('../src/requirement-discovery.mjs');
  const messages = [
    'i wanna build a app for educational purpose for 2000 students where every person can login and look at their progress, attendance and fees',
    'this helps the students shift from traditional offline to digitalize their profiles',
    'i said students...'
  ];
  const spec = normalizeRequirementSpec(extractExplicitRequirementsFromMessages(messages), messages);
  const readiness = assessDiscoveryReadiness(spec);

  assert.match(spec.problem, /traditional offline processes/i);
  assert.deepEqual(spec.targetUsers, ['Students']);
  assert.ok(spec.capabilities.length >= 4);
  assert.equal(readiness.ready, false);
  assert.deepEqual(readiness.missingFields, ['dataDecision']);
  const nextQuestion = chooseNextDiscoveryQuestion(
  readiness,
  'Who will use this product?',
  messages.map(content => ({ role: 'user', content }))
);
  assert.match(nextQuestion, /who will provide and update the student records/i);
  assert.doesNotMatch(nextQuestion, /who will use|main things users must be able/i);
  const acknowledgement = buildDiscoveryAcknowledgement(spec, readiness);
  assert.doesNotMatch(acknowledgement, /\?/);
  assert.match(acknowledgement, /Students/i);
  assert.match(acknowledgement, /attendance/i);

  const completedMessages = [...messages, 'Teachers will enter and update attendance, progress and fee records in the app.'];
  const completed = normalizeRequirementSpec(extractExplicitRequirementsFromMessages(completedMessages), completedMessages);
  const completedReadiness = assessDiscoveryReadiness(completed);
  assert.equal(completed.fieldStatus.dataDecision, 'confirmed');
  assert.equal(completedReadiness.ready, true);
  assert.deepEqual(completedReadiness.missingFields, []);
});


// ---- Cross-domain discovery regressions ------------------------------------

test('inferred capability updates cannot erase previously captured capabilities', () => {
  const messages = [
    'I want a task management app.',
    'Users should be able to create new tasks, view their personal task list, edit existing tasks, delete tasks and mark tasks as complete.'
  ];

  const previous = normalizeRequirementSpec({
    capabilities: [
      'Create new tasks',
      'View personal task list',
      'Edit existing tasks',
      'Delete tasks',
      'Mark tasks as complete'
    ],
    fieldStatus: { capabilities: 'inferred' }
  }, messages);

  const merged = mergeRequirementSpecs(previous, {
    capabilities: ['Edit existing tasks', 'Delete tasks'],
    fieldStatus: { capabilities: 'inferred' }
  }, messages);

  assert.deepEqual(merged.capabilities, [
    'Create new tasks',
    'View personal task list',
    'Edit existing tasks',
    'Delete tasks',
    'Mark tasks as complete'
  ]);
});

test('extracts all five capabilities from a numbered action list', async () => {
  const { extractExplicitRequirementsFromMessages } =
    await import('../src/requirement-discovery.mjs');

  const message = `Users should be able to:
1. Create new tasks.
2. View their personal task list.
3. Edit existing tasks.
4. Delete tasks.
5. Mark tasks as complete.`;

  const spec = normalizeRequirementSpec(
    extractExplicitRequirementsFromMessages([message]),
    [message]
  );

  assert.deepEqual(spec.capabilities, [
    'Create new tasks',
    'View their personal task list',
    'Edit existing tasks',
    'Delete tasks',
    'Mark tasks as complete'
  ]);

  assert.equal(spec.fieldStatus.capabilities, 'confirmed');
});

test('extracts a general user workflow and per-user privacy requirements', async () => {
  const { extractExplicitRequirementsFromMessages } =
    await import('../src/requirement-discovery.mjs');

  const workflow = `1. The user opens their personal task dashboard.
2. They create a task by entering its title and optional description.
3. The new task appears in their personal task list.
4. They can edit the task whenever details change.
5. They can mark a task as complete when finished.
6. They can delete tasks they no longer need.`;

  const privacy = 'Each user must only access their own tasks.';

  const spec = normalizeRequirementSpec(
    extractExplicitRequirementsFromMessages([workflow, privacy]),
    [workflow, privacy]
  );

  assert.equal(spec.fieldStatus.workflows, 'confirmed');
  assert.ok(spec.workflows.length > 0);
  assert.equal(spec.fieldStatus.securityDecision, 'confirmed');
  assert.match(spec.securityDecision, /own tasks|private/i);
  assert.doesNotMatch(spec.securityDecision, /Cognito|Firebase|OAuth/i);
});

test('data discovery questions are domain-neutral', () => {
  const question = chooseNextDiscoveryQuestion({
    ready: false,
    missingFields: ['dataDecision']
  });

  assert.doesNotMatch(
    question,
    /students?|teachers?|school system|administrators/i
  );
  assert.match(question, /information|data|records|store/i);
});
