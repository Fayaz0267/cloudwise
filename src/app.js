import { explainNode, explainEdge, nodeLabel } from './architecture-explanations.js';
import { readProjectStore, writeProjectStore, createProjectRecord, appendProjectVersion, updateActiveProjectVersion, versionLabel, MAX_SAVED_PROJECTS } from './project-store.js';

const catalog = {
  cloudfront: { name:'CloudFront', short:'CDN', color:'#8b5cf6', icon:'◎', description:'Delivers your static web app from an S3 origin and can route /api traffic to API Gateway.', why:'It is useful when you want one public entry point for static assets and API routes, with caching for the static files.', beginner:'Think of it as the front door and delivery network: it serves the website files and can forward API requests to your backend.' },
  s3: { name:'Amazon S3', short:'Object storage', color:'#16a36a', icon:'▧', description:'Stores static website assets and user-uploaded files as objects.', why:'CloudFront can use an S3 bucket as the private origin for the built frontend. Separate buckets or prefixes can keep uploads apart.', beginner:'Think of S3 as online file storage. CloudFront can fetch your website files from it when a visitor opens the app.' },
  apigateway: { name:'API Gateway', short:'API entry', color:'#d97706', icon:'⇄', description:'Receives API requests from your frontend and routes them to backend functions.', why:'It gives your frontend a managed HTTPS endpoint without running your own web server.', beginner:'It is the reception desk for your app: requests arrive here and get sent to the right backend.' },
  lambda: { name:'AWS Lambda', short:'Serverless logic', color:'#e87922', icon:'ϟ', description:'Runs backend code only when requests or events arrive.', why:'Great for early projects because you do not manage a server that stays on all day.', beginner:'It is a small piece of code that wakes up, does a task, and stops when the task is finished.' },
  dynamodb: { name:'DynamoDB', short:'NoSQL database', color:'#3978d5', icon:'▦', description:'Stores app records such as users, products, messages or tasks.', why:'A managed database that can scale without you managing database servers.', beginner:'Think of it as a fast, managed place to store the information your app works with.' },
  cognito: { name:'Amazon Cognito', short:'Authentication', color:'#0d9488', icon:'⬡', description:'Handles sign-up, sign-in and user identity.', why:'Avoid building password storage and authentication flows from scratch.', beginner:'It handles the sign-in and sign-up part so you can focus on your app.' },
  bedrock: { name:'Amazon Bedrock', short:'Generative AI', color:'#7c3aed', icon:'✧', description:'Lets your backend call foundation models for AI features.', why:'Use it only when your product genuinely needs generative AI; it adds per-request token costs.', beginner:'It gives your app access to AI models without you hosting the models yourself.' },
  sqs: { name:'Amazon SQS', short:'Message queue', color:'#0284c7', icon:'☷', description:'Holds background jobs until workers are ready to process them.', why:'Useful for slow tasks such as sending emails, generating reports or processing uploads.', beginner:'It is a to-do queue between parts of your app, so one slow task does not block the user.' },
  sns: { name:'Amazon SNS', short:'Notifications', color:'#ca8a04', icon:'♢', description:'Publishes notifications to subscribed endpoints such as SMS or other notification consumers.', why:'Use it for pub/sub notifications or SMS after your backend decides a message should be sent.', beginner:'It is a broadcast bell: your app publishes a message and SNS fans it out to subscribed destinations.' },
  ses: { name:'Amazon SES', short:'Email delivery', color:'#0f8fb8', icon:'✉', description:'Sends application-generated email such as event reminders and transactional messages.', why:'Use it when your app needs to send email. Sender identities must be verified, and new accounts may begin in a restricted sandbox.', beginner:'It is your app’s email-sending service. Your backend asks SES to send a message to a user.' },
  eventbridge: { name:'EventBridge', short:'Event routing', color:'#0f766e', icon:'⌘', description:'Routes application events between services based on rules.', why:'Useful when several parts of an app need to react to the same event. It is different from a time-based schedule.', beginner:'It is a switchboard that passes event messages to the services that need to react.' },
  scheduler: { name:'EventBridge Scheduler', short:'Scheduled triggers', color:'#0f766e', icon:'◷', description:'Runs a one-time or recurring target at a specified time, such as when a task becomes due.', why:'Use it for due-date reminders. SQS stores work in a queue; it does not decide when a reminder is due.', beginner:'Think of it as an alarm clock for your app: it wakes up the reminder workflow at the right time.' },
  rds: { name:'Amazon RDS', short:'SQL database', color:'#2563eb', icon:'▤', description:'Runs a managed relational database such as PostgreSQL or MySQL.', why:'Choose it when your data has clear relationships and needs SQL transactions or joins.', beginner:'It is a managed database with tables and relationships, like a more powerful spreadsheet.' },
  stepfunctions: { name:'AWS Step Functions', short:'Workflow orchestration', color:'#7c5cc4', icon:'⑂', description:'Coordinates multi-step workflows with states, branching, retries, timeouts and execution history.', why:'Use it when a business process has meaningful stages or branches that are hard to manage as nested Lambda code.', beginner:'It is a visual flow manager that keeps track of which step should happen next and what to do when a step fails.' },
  ecs: { name:'Amazon ECS on Fargate', short:'Container compute', color:'#2563a8', icon:'▣', description:'Runs containerized services and tasks without managing EC2 container hosts, using AWS Fargate capacity.', why:'Choose it when the app genuinely needs Docker containers, long-running processes, or container-based microservices.', beginner:'Package your application into a container and let AWS run it without you maintaining the servers underneath.' },
  ecr: { name:'Amazon ECR', short:'Container image registry', color:'#b45309', icon:'▤', description:'Stores versioned container images that ECS tasks can pull when deploying or starting.', why:'It is a natural private image registry for ECS/Fargate, though an external trusted registry can also be used.', beginner:'It is a private shelf where your built container images are stored until your app needs to run them.' },
  elasticache: { name:'Amazon ElastiCache', short:'In-memory cache', color:'#c02665', icon:'ϟ', description:'Provides low-latency in-memory caching for frequently accessed data or sessions.', why:'Use it only when repeated reads or latency requirements justify maintaining a cache alongside the source-of-truth database.', beginner:'It keeps frequently used information close at hand so the app does not need to fetch it from the main database every time.' },
  opensearch: { name:'Amazon OpenSearch Service', short:'Search and indexing', color:'#0f766e', icon:'⌕', description:'Indexes data for full-text, relevance-ranked, faceted or log/document search.', why:'Use it when simple database queries are insufficient for the search experience. It adds index synchronization and operational cost.', beginner:'It builds a search index so people can find relevant words and documents quickly, even when the match is not an exact database key.' },
  appsync: { name:'AWS AppSync', short:'GraphQL API & subscriptions', color:'#d97706', icon:'◈', description:'Provides a managed GraphQL API with resolver integrations and subscriptions for real-time client updates.', why:'Use it when a GraphQL client API or GraphQL subscriptions are actual product needs. Do not add it automatically beside API Gateway.', beginner:'It gives the frontend one GraphQL endpoint to request data and subscribe to live changes.' },
  kinesis: { name:'Amazon Kinesis Data Streams', short:'Event streaming', color:'#0f766e', icon:'≋', description:'Ingests ordered event records for near-real-time stream consumers and analytics.', why:'Use it for continuous high-volume streams such as telemetry or clickstreams, not ordinary background jobs.', beginner:'It is a stream of event records that producers write to and consumers read as the events arrive.' },
  mediaconvert: { name:'AWS Elemental MediaConvert', short:'Video transcoding', color:'#7c3aed', icon:'▶', description:'Converts uploaded video into selected formats, codecs, resolutions or adaptive-bitrate outputs.', why:'Use it when the product transforms video files; simple storage and playback do not require it.', beginner:'It converts a video into the formats and sizes your app needs to play on different devices.' },
  textract: { name:'Amazon Textract', short:'Document extraction', color:'#0d9488', icon:'▤', description:'Extracts text, tables and form fields from scanned documents and images.', why:'Use it when users need information extracted from scanned documents, not just uploaded and stored.', beginner:'It reads scanned forms and documents and turns the visible text and tables into structured data.' },
  transcribe: { name:'Amazon Transcribe', short:'Speech to text', color:'#2563eb', icon:'◖', description:'Converts recorded or streamed audio into transcripts and captions.', why:'Use it when audio-to-text or caption generation is an explicit product feature.', beginner:'It listens to audio and turns spoken words into text that the app can store or search.' }
};
const examples = [
  { label:'Student task tracker', text:'A student task tracker where users sign in, create tasks, set due dates, and receive reminders.' },
  { label:'Food delivery MVP', text:'A food delivery app with customer sign-in, restaurant menus, order placement, order status updates, and an admin dashboard.' },
  { label:'Photo sharing app', text:'A photo sharing app where users create accounts, upload images, add captions, and view a feed.' },
  { label:'AI study assistant', text:'An AI study assistant where students upload notes, ask questions, and get short explanations generated by AI.' }
];
const scenarioInfo = {
  low:{ label:'Prototype', volume:'1,000 API calls / month', note:'A few testers, light uploads, and short sessions.' },
  medium:{ label:'Small launch', volume:'25,000 API calls / month', note:'A small group of real users using the app regularly.' },
  growth:{ label:'Growing app', volume:'250,000 API calls / month', note:'A busier app with more frequent reads, writes and uploads.' }
};
const state = { idea:'A student task tracker where users sign in, create tasks, set due dates, and receive reminders.', scenario:'low', architecture:null, selected:'logic', selectedEdge:null, assumptionsOpen:false, zoom:1, toastTimer:null, isRepairing:false, isGenerating:false, isImproving:false, lastRepair:null, lastProjectPersistence:true, lastProjectSaveError:'', pricing:null, pricingError:'', isFetchingPricing:false, snsTopicType:'', snsEndpoint:'', sesPricingPlan:'', savedProjects:[], projectId:null, currentVersionId:null, librarySelectedProjectId:null, discovery:null, confirmedRequirements:null, confirmedDiscoveryMessages:[], isDiscovering:false };
const DISCOVERY_DRAFT_KEY = 'cloudwise.discoveryDraft.v1';
function saveDiscoveryDraft(){
  try{
    if(!state.discovery){sessionStorage.removeItem(DISCOVERY_DRAFT_KEY);return;}
    const draft={
      version:2,updatedAt:Date.now(),idea:state.discovery.idea,messages:state.discovery.messages,
      spec:state.discovery.spec,readiness:state.discovery.readiness,intent:state.discovery.intent,
      generationMode:state.discovery.generationMode,replyText:byId('discoveryReply')?.value||'',
      lastError:state.discovery.lastError||'',statusNotice:state.discovery.statusNotice||'',
      degraded:state.discovery.degraded===true
    };
    sessionStorage.setItem(DISCOVERY_DRAFT_KEY,JSON.stringify(draft));
  }catch{}
}
function restoreDiscoveryDraft(){
  try{
    const raw=sessionStorage.getItem(DISCOVERY_DRAFT_KEY);
    if(!raw)return false;
    const draft=JSON.parse(raw);
    if(![1,2].includes(draft?.version)||Date.now()-Number(draft.updatedAt||0)>24*60*60*1000||typeof draft.idea!=='string'||!Array.isArray(draft.messages))return false;
    const messages=draft.messages.filter(item=>['user','assistant'].includes(item?.role)&&typeof item.content==='string').slice(-30);
    let replyText=typeof draft.replyText==='string'?draft.replyText.slice(0,1200):'';
    // If the tab closed while the last user turn was in flight, move it back
    // into the composer so the user can retry without seeing it twice.
    if(messages.at(-1)?.role==='user'){
      if(!replyText)replyText=messages.at(-1).content;
      messages.pop();
    }
    state.discovery={
      idea:draft.idea.slice(0,1200),messages,spec:draft.spec&&typeof draft.spec==='object'?draft.spec:null,
      readiness:draft.readiness&&typeof draft.readiness==='object'?draft.readiness:null,
      intent:['project','question','ambiguous'].includes(draft.intent)?draft.intent:'ambiguous',
      generationMode:draft.generationMode==='regenerate'?'regenerate':'new',
      lastError:typeof draft.lastError==='string'&&draft.lastError?draft.lastError:(draft.messages.at(-1)?.role==='user'?'Your previous reply was interrupted before CloudWise acknowledged it. It has been restored in the reply box; send it again to retry.':''),
      statusNotice:typeof draft.statusNotice==='string'?draft.statusNotice:'',
      degraded:draft.degraded===true,replyText
    };
    return true;
  }catch{return false;}
}
function clearDiscoveryDraft(){try{sessionStorage.removeItem(DISCOVERY_DRAFT_KEY);}catch{}}

function makeNode(id, service, detail) { return { id, service, detail:detail || catalog[service].description }; }
function makeEdge(id, source, target, label='') { return { id, source, target, label }; }
function inferName(text) {
  const t=text.toLowerCase();
  if(t.includes('food')||t.includes('restaurant')) return 'Food delivery app';
  if(t.includes('photo')||t.includes('image')) return 'Photo sharing app';
  if(t.includes('study')||t.includes('notes')) return 'AI study assistant';
  if(t.includes('task')) return 'Task tracker';
  const c=text.replace(/^(build|create|make|design)\s+(me\s+)?/i,'').split(/[.!?\n]/)[0].trim();
  return c ? c.slice(0,34).replace(/^./,x=>x.toUpperCase()) : 'Your app';
}
function buildDemoArchitecture(idea, scenario='low') {
  const text=idea.toLowerCase();
  const hasAI=/\b(ai|artificial intelligence|chatbot|assistant|generate|summari[sz]|recommend|ask questions)\b/.test(text);
  const hasFiles=/\b(upload|photo|image|file|document|pdf|video|picture|notes)\b/.test(text);
  const hasAuth=/\b(sign.?in|login|sign.?up|account|user|student|profile|customer)\b/.test(text);
  const hasNotifications=/\b(remind\w*|notifications?|alerts?|sms|status updates?)\b|\bemail\s+(?:reminders?|notifications?|alerts?|updates?)\b/.test(text);
  const emailNotifications=/\bemail\w*\b/.test(text);
  const relational=/\b(order|payment|booking|relationship|transaction|inventory|restaurant|delivery)\b/.test(text);
  const db=relational?'rds':'dynamodb';
  const nodes=[
    makeNode('frontend','cloudfront','Delivers the built web app. CloudFront uses the static-assets S3 bucket as its origin and can route /api requests to API Gateway.'),
    makeNode('static-assets','s3','Stores the compiled HTML, CSS, JavaScript and other static frontend assets served through CloudFront.'),
    makeNode('api','apigateway'),
    makeNode('logic','lambda'),
    makeNode('data',db)
  ];
  const edges=[
    makeEdge('e1','frontend','static-assets','Static asset origin'),
    makeEdge('e2','frontend','api','/api route'),
    makeEdge('e3','api','logic','API call'),
    makeEdge('e4','logic','data','Read / write')
  ];
  if(hasAuth){
    nodes.push(makeNode('auth','cognito','Cognito handles registration and sign-in. The frontend sends a verified identity token with API calls.'));
    edges.push(makeEdge('e5','auth','api','Identity token'));
  }
  if(hasFiles){
    nodes.push(makeNode('storage','s3','Store user uploads in an S3 bucket separate from the frontend assets. Keep file metadata and ownership in the database.'));
    edges.push(makeEdge('e6','logic','storage','Upload / fetch file'));
  }
  if(hasAI){
    nodes.push(makeNode('ai','bedrock','Lambda calls a Bedrock model. Keep prompts and model calls on the backend, never in browser code.'));
    edges.push(makeEdge('e7','logic','ai','AI inference'));
  }
  if(hasNotifications){
    nodes.push(makeNode('schedule','scheduler','When a user creates or changes a due date, the backend creates or updates a one-time EventBridge Scheduler schedule. At the due time, Scheduler invokes a dedicated reminder Lambda function.'));
    nodes.push(makeNode('reminder-worker','lambda','A separate Lambda function checks the task and user preferences, then prepares the reminder. Keeping it separate from the API handler makes the scheduled workflow easier to understand and operate.'));
    const deliveryService=emailNotifications?'ses':'sns';
    nodes.push(makeNode('notify',deliveryService,emailNotifications?'The reminder function asks Amazon SES to send the email reminder. Verify a sender identity and check whether the SES account is still in its sandbox.':'The reminder function publishes a notification through SNS to subscribed endpoints.'));
    edges.push(
      makeEdge('e8','logic','schedule','Create / update schedule'),
      makeEdge('e9','schedule','reminder-worker','Invoke at due time'),
      makeEdge('e10','reminder-worker','notify',emailNotifications?'Send email reminder':'Publish notification')
    );
  }
  const watchouts=[];
  if(!hasAI) watchouts.push('Skip Amazon Bedrock unless an AI feature is a core requirement.');
  if(!hasFiles) watchouts.push('Skip a separate upload bucket until users need to upload files; S3 is still used here for the static frontend origin.');
  if(!hasNotifications) watchouts.push('Skip scheduled triggers and notification services until the app needs time-based reminders or alerts.');
  if(!hasAuth) watchouts.push('For a public prototype, authentication can be postponed until private user data is introduced.');
  if(hasNotifications) watchouts.push(emailNotifications?'EventBridge Scheduler handles the due time; Amazon SES sends email. Verify the sender identity and SES sending status.':'EventBridge Scheduler handles the due time; SNS handles notification delivery. SQS is a queue, not a scheduler.');
  watchouts.push(relational?'A relational database is suggested because orders and bookings often need transactions. Validate the smallest suitable database option.':'DynamoDB is a NoSQL database; it is not a drop-in replacement for a relational database.');
  if(hasAI) watchouts.push('AI model invocation adds a separate token-based cost. Set request limits and avoid sending sensitive user data unnecessarily.');
  return {
    appName:inferName(idea),
    summary:`A simple serverless starting point for ${inferName(idea).toLowerCase()}, designed for ${scenario==='low'?'a small prototype workload':scenario==='medium'?'around 10× prototype traffic':'around 100× prototype traffic'}.`,
    region:'ap-south-1', architectureStyle:'Serverless-first', nodes, edges,
    assumptions:[
      'The application workload is planned for Mumbai (ap-south-1).',
      'CloudFront serves the static frontend from an S3 origin; /api requests are routed to API Gateway.',
      'A single environment and one small application workload are assumed; no multi-region disaster recovery.',
      'For due-date reminders, the backend creates one-time EventBridge Scheduler schedules; a separate Lambda worker handles the reminder; SNS is used for delivery.',
      'Usage scenario changes estimate assumptions, not the architecture itself.'
    ],
    watchouts,
    learningPath:[
      'Build and test the frontend locally first.',
      'Host static assets in S3 and put CloudFront in front of the bucket.',
      'Create one API endpoint and connect it to a small Lambda function.',
      ...(hasNotifications?['Create a due-date schedule and test the reminder workflow end to end.']:[]),
      'Add authentication and data storage only after the request and response flow is clear.',
      ...(hasAI?['Add Bedrock behind Lambda and measure tokens per request.']:[])
    ].slice(0,4),
    pricingStatus:'demo'
  };
}
function byId(id){return document.getElementById(id);}
function makeId(prefix='cw'){return `${prefix}-${globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2,9)}`}`;}
function cloneData(value){return value===undefined?undefined:JSON.parse(JSON.stringify(value));}
function currentProject(){return state.savedProjects.find(project=>project.id===state.projectId)||null;}
function snapshotCurrent(kind='manual'){
  return {kind,architecture:cloneData(state.architecture),pricing:cloneData(state.pricing),scenario:state.scenario,snsTopicType:state.snsTopicType,snsEndpoint:state.snsEndpoint,sesPricingPlan:state.sesPricingPlan,selected:state.selected,selectedEdge:state.selectedEdge,lastRepair:cloneData(state.lastRepair),requirementsSpec:cloneData(state.confirmedRequirements),discoveryMessages:cloneData(state.confirmedDiscoveryMessages)};
}
function persistProjectStore({notify=false}={}){
  const result=writeProjectStore({projects:state.savedProjects,activeProjectId:state.projectId});
  state.lastProjectSaveError=result.ok?'':result.error;
  if(!result.ok&&notify)showToast(result.error);
  syncSavedProjectCount();
  return result.ok;
}
function syncSavedProjectCount(){
  const count=state.savedProjects.length;
  const label=byId('savedProjectCount');if(label)label.textContent=String(count);
  const saveButton=byId('saveProjectBtn');
  if(saveButton)saveButton.textContent=currentProject()?'Saved · update':'Save project';
}
function createSavedProject(kind='generated'){
  const snapshot=snapshotCurrent(kind);
  const project=createProjectRecord({id:makeId('project'),idea:state.idea,name:state.architecture?.appName||'Untitled project',snapshot});
  state.savedProjects.unshift(project);
  state.savedProjects=state.savedProjects.slice(0,MAX_SAVED_PROJECTS);
  state.projectId=project.id;state.currentVersionId=project.activeVersionId;
  state.lastProjectPersistence=persistProjectStore();
  return project;
}
function appendSavedVersion(kind='regenerated'){
  const project=currentProject();
  if(!project){createSavedProject(kind);return;}
  const updated=appendProjectVersion(project,snapshotCurrent(kind),kind);
  state.savedProjects=state.savedProjects.map(item=>item.id===project.id?updated:item);
  state.currentVersionId=updated.activeVersionId;
  state.lastProjectPersistence=persistProjectStore();
  return state.lastProjectPersistence;
}
function updateSavedVersion(){
  const project=currentProject();
  if(!project)return false;
  try{
    const updated=updateActiveProjectVersion(project,snapshotCurrent(project.versions.find(v=>v.id===project.activeVersionId)?.kind||'manual'));
    state.savedProjects=state.savedProjects.map(item=>item.id===project.id?updated:item);
    state.currentVersionId=updated.activeVersionId;
    state.lastProjectPersistence=persistProjectStore();
    return state.lastProjectPersistence;
  }catch(error){console.warn('Could not update saved CloudWise project:',error);return false;}
}
function saveCurrentProject(){
  if(!state.architecture)return;
  if(currentProject()){
    const ok=updateSavedVersion();
    showToast(ok?'Project changes saved in this browser.':`Could not update this saved project: ${state.lastProjectSaveError||'browser storage is unavailable.'}`);
  }else{
    createSavedProject('manual');
    showToast(state.lastProjectPersistence?'Project saved in this browser.':`Project is available in this tab, but could not be saved: ${state.lastProjectSaveError}`);
  }
  renderLibrary();syncSavedProjectCount();
}
function restoreProjectVersion(project,version,{close=true,notify=true}={}){
  if(!project||!version?.architecture)return;
  state.projectId=project.id;state.currentVersionId=version.id;state.idea=project.idea||'';
  state.architecture=cloneData(version.architecture);state.pricing=cloneData(version.pricing);state.pricingError='';
  state.scenario=version.scenario||'low';state.snsTopicType=version.snsTopicType||'';state.snsEndpoint=version.snsEndpoint||'';state.sesPricingPlan=version.sesPricingPlan||'';
  state.selected=version.selected||state.architecture.nodes?.[0]?.id||null;state.selectedEdge=version.selectedEdge||null;state.lastRepair=cloneData(version.lastRepair)||null;state.confirmedRequirements=cloneData(version.requirementsSpec)||null;state.confirmedDiscoveryMessages=cloneData(version.discoveryMessages)||[];state.discovery=null;state.zoom=1;
  byId('ideaInput').value=state.idea;updateCount();setIdeaFeedback('');
  const updatedProject={...project,activeVersionId:version.id,updatedAt:new Date().toISOString()};
  state.savedProjects=state.savedProjects.map(item=>item.id===project.id?updatedProject:item);
  persistProjectStore();renderPlan();renderArchitectureActions();
  const source=state.architecture.generation?.provider==='Amazon Bedrock'?'SAVED ARCHITECTURE · BEDROCK':'SAVED ARCHITECTURE';
  byId('modeTag').innerHTML=`<i></i> ${source}`;
  if(close)closeLibrary();if(notify)showToast('Saved architecture reopened. No Bedrock call was made.');
}
function renderLibrary(){
  const list=byId('libraryProjectList');if(!list)return;
  const projects=[...state.savedProjects].sort((a,b)=>new Date(b.updatedAt)-new Date(a.updatedAt));
  byId('libraryProjectCount').textContent=String(projects.length);
  byId('libraryEmpty').classList.toggle('hidden',projects.length>0);
  list.innerHTML=projects.map(project=>`<button type="button" class="library-project-card ${project.id===state.librarySelectedProjectId?'active':''}" data-library-project="${escapeHtml(project.id)}"><strong>${escapeHtml(project.name)}</strong><span>${escapeHtml(project.idea.slice(0,105))}${project.idea.length>105?'…':''}</span><small>${project.versions.length} version${project.versions.length===1?'':'s'} · Updated ${escapeHtml(new Date(project.updatedAt).toLocaleDateString())}</small></button>`).join('');
  list.querySelectorAll('[data-library-project]').forEach(button=>button.addEventListener('click',()=>{state.librarySelectedProjectId=button.dataset.libraryProject;renderLibrary();}));
  const selected=projects.find(project=>project.id===state.librarySelectedProjectId)||projects[0];
  if(!selected){byId('librarySelectionHeader').innerHTML='<strong>No project selected</strong><span>Save or generate an architecture to create your first project.</span>';byId('libraryVersionList').innerHTML='';return;}
  state.librarySelectedProjectId=selected.id;
  byId('librarySelectionHeader').innerHTML=`<strong>${escapeHtml(selected.name)}</strong><span>${escapeHtml(selected.idea)}<br>${selected.versions.length} saved version${selected.versions.length===1?'':'s'} · Created ${escapeHtml(new Date(selected.createdAt).toLocaleString())}</span>`;
  const versions=[...selected.versions].reverse();
  byId('libraryVersionList').innerHTML=versions.map((version,index)=>`<div class="library-version-card ${version.id===selected.activeVersionId?'active':''}"><div class="library-version-meta"><strong>v${selected.versions.length-index} · ${escapeHtml(version.label||versionLabel(version.kind))}</strong><span>${escapeHtml(new Date(version.createdAt).toLocaleString())}${version.scenario?` · ${escapeHtml(version.scenario)}`:''}</span></div><div class="library-version-actions"><button type="button" class="open-version" data-open-version="${escapeHtml(version.id)}">Open</button></div></div>`).join('')+`<div class="library-delete-row"><button type="button" class="library-delete-btn" id="deleteProjectBtn">Delete project</button></div>`;
  byId('libraryVersionList').querySelectorAll('[data-open-version]').forEach(button=>button.addEventListener('click',()=>restoreProjectVersion(selected,selected.versions.find(version=>version.id===button.dataset.openVersion))));
  byId('deleteProjectBtn')?.addEventListener('click',()=>deleteSavedProject(selected.id));
}
function openLibrary(){state.librarySelectedProjectId=state.projectId||state.savedProjects[0]?.id||null;renderLibrary();byId('savedProjectsModal').classList.remove('hidden');byId('closeLibraryBtn').focus();}
function closeLibrary(){byId('savedProjectsModal')?.classList.add('hidden');}
function deleteSavedProject(projectId){
  const project=state.savedProjects.find(item=>item.id===projectId);if(!project)return;
  if(!window.confirm(`Delete “${project.name}” and its ${project.versions.length} saved version(s) from this browser?`))return;
  state.savedProjects=state.savedProjects.filter(item=>item.id!==projectId);
  if(state.projectId===projectId){state.projectId=null;state.currentVersionId=null;}
  state.librarySelectedProjectId=state.savedProjects[0]?.id||null;
  persistProjectStore();renderLibrary();showToast('Saved project deleted from this browser.');
}
function renderArchitectureActions(){
  const ready=Boolean(state.architecture?.generation?.provider==='Amazon Bedrock');
  byId('architectureActions')?.classList.toggle('hidden',!ready);
  const regenerate=byId('regenerateBtn'),improve=byId('improveBtn');
  if(regenerate)regenerate.disabled=state.isGenerating||state.isImproving;
  if(improve)improve.disabled=state.isGenerating||state.isImproving;
  syncSavedProjectCount();
}
function uniqueServices(){return [...new Set(state.architecture.nodes.map(n=>n.service))];}
function showToast(message){const el=byId('toast');el.textContent=message;el.classList.remove('hidden');clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>el.classList.add('hidden'),2700);}
function getNodePositions(nodes,width,height){
  const mobile=width<650; const cols=mobile?2:4; const rows=Math.ceil(nodes.length/cols); const gapTop=mobile?70:70; const gapBottom=mobile?70:80;
  const usable=height-gapTop-gapBottom; const positions={};
  nodes.forEach((n,i)=>{const row=Math.floor(i/cols),col=i%cols;positions[n.id]={x:width*(col+.5)/cols,y:gapTop+(rows<=1?usable/2:row*usable/(rows-1))};});
  return {positions,rows,cols};
}
function renderDiagram(){
  const stage=byId('diagram'); const width=stage.clientWidth||800; const nodes=state.architecture.nodes; const mobile=width<650; const cols=mobile?2:4; const rows=Math.ceil(nodes.length/cols); const height=Math.max(365, mobile?rows*115+100:rows*125+95); stage.style.height=height+'px';
  const layout=getNodePositions(nodes,width,height); const {positions}=layout;
  const lines=state.architecture.edges.map(e=>{
    const a=positions[e.source],b=positions[e.target];if(!a||!b)return'';
    const dx=b.x-a.x,dy=b.y-a.y,bend=Math.max(25,Math.abs(dx)*.28),c1x=a.x+(dx>=0?bend:-bend),c2x=b.x-(dx>=0?bend:-bend);
    const d=`M ${a.x} ${a.y} C ${c1x} ${a.y}, ${c2x} ${b.y}, ${b.x} ${b.y}`;
    const selected=state.selectedEdge===e.id;
    const source=nodes.find(n=>n.id===e.source),target=nodes.find(n=>n.id===e.target);
    const accessibleLabel=`Explain connection: ${source?nodeLabel(source,catalog):e.source} to ${target?nodeLabel(target,catalog):e.target}`;
    return `<g class="diagram-edge-group"><path class="diagram-edge-visible${selected?' selected':''}" d="${d}" ${selected?'marker-end="url(#arrowheadSelected)"':'marker-end="url(#arrowhead)"'}></path><path class="diagram-edge-hit" data-edge-id="${escapeHtml(e.id)}" d="${d}" tabindex="0" role="button" aria-label="${escapeHtml(accessibleLabel)}"><title>${escapeHtml(e.label||accessibleLabel)}</title></path></g>`;
  }).join('');
  stage.innerHTML=`<svg class="diagram-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"><defs><marker id="arrowhead" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="none" stroke="#aab7c9" stroke-width="1.2"/></marker><marker id="arrowheadSelected" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="none" stroke="#6b5ce7" stroke-width="1.4"/></marker></defs>${lines}</svg>`;
  stage.querySelectorAll('.diagram-edge-hit').forEach(path=>{
    const select=()=>{state.selectedEdge=path.dataset.edgeId;state.selected=null;renderDiagram();renderDetails();};
    path.addEventListener('click',select);
    path.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();select();}});
  });
  nodes.forEach(n=>{
    const m=catalog[n.service],p=positions[n.id];if(!m||!p)return;
    const btn=document.createElement('button');btn.className='diagram-node'+(state.selected===n.id&&!state.selectedEdge?' selected':'');btn.type='button';btn.style.left=p.x+'px';btn.style.top=p.y+'px';
    const title=nodeLabel(n,catalog);
    btn.setAttribute('aria-label',`Explain ${title} (${m.name})`);
    btn.innerHTML=`<span class="node-icon" style="color:${m.color};background:${m.color}18">${m.icon}</span><span class="node-copy"><span class="node-title">${escapeHtml(title)}</span><span class="node-subtitle">${escapeHtml(m.short)}</span></span><span class="node-indicator" style="background:${m.color}"></span>`;
    btn.addEventListener('click',()=>{state.selected=n.id;state.selectedEdge=null;renderDiagram();renderDetails();});stage.appendChild(btn);
  });
  stage.style.transform=`scale(${state.zoom})`;
}
function escapeHtml(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function renderNodeDetails(node){
  const info=explainNode(node,state.architecture,catalog),m=catalog[node.service];
  const flowList=(items,empty)=>items.length?items.map(item=>`<button type="button" class="flow-connection-chip" data-select-edge="${escapeHtml(item.edgeId)}"><strong>${escapeHtml(item.nodeLabel)}</strong><span>${escapeHtml(item.label)}</span></button>`).join(''):`<span class="flow-empty">${empty}</span>`;
  byId('serviceDetail').innerHTML=`
    <div class="selected-service-top"><div class="selected-service-icon" style="color:${m.color};background:${m.color}14">${m.icon}</div><div class="selected-service-name"><strong>${escapeHtml(info.title)}</strong><span>${escapeHtml(info.serviceName)} · ${escapeHtml(info.serviceType)}</span></div><span class="selected-badge">✓ In your plan</span></div>
    <div class="explain-block"><strong>WHAT THIS AWS SERVICE DOES</strong><p>${escapeHtml(info.serviceOverview)}</p></div>
    <div class="explain-block"><strong>ROLE IN THIS ARCHITECTURE</strong><p>${escapeHtml(info.role)}</p></div>
    <div class="why-line"><strong>WHY THIS SERVICE</strong><span>${escapeHtml(info.why)}</span></div>
    <div class="node-flow-grid"><div class="node-flow-column"><strong>RECEIVES FROM</strong>${flowList(info.incoming,'No incoming connection shown.')}</div><div class="node-flow-column"><strong>SENDS TO</strong>${flowList(info.outgoing,'No outgoing connection shown.')}</div></div>
    <div class="implementation-note"><strong>IMPLEMENTATION NOTES</strong><span>${escapeHtml(info.notes)}</span></div>
    <div class="simplify-note"><strong>CAN THIS BE SIMPLIFIED?</strong><span>${escapeHtml(info.simplification)}</span></div>
    <div class="beginner-tip"><div class="tip-icon">▤</div><div><strong>Think of it this way</strong><span>${escapeHtml(info.beginner)}</span></div></div>`;
}
function renderConnectionDetails(edge){
  const info=explainEdge(edge,state.architecture,catalog);
  byId('serviceDetail').innerHTML=`
    <div class="selected-service-top connection-top"><div class="selected-service-icon connection-icon">↗</div><div class="selected-service-name"><strong>${escapeHtml(info.title)}</strong><span>${escapeHtml(info.label)} · Directed connection</span></div><span class="connection-badge">↔ Flow</span></div>
    <div class="connection-endpoints"><span>${escapeHtml(info.sourceLabel)}</span><b>→</b><span>${escapeHtml(info.targetLabel)}</span></div>
    <div class="explain-block"><strong>WHAT MOVES ALONG THIS CONNECTION</strong><p>${escapeHtml(info.whatMoves)}</p></div>
    <div class="why-line"><strong>WHY THESE SERVICES CONNECT</strong><span>${escapeHtml(info.why)}</span></div>
    <div class="implementation-note"><strong>IMPLEMENTATION NOTES</strong><span>${escapeHtml(info.setup)}</span></div>
    <div class="simplify-note"><strong>CAN THIS CONNECTION BE SIMPLIFIED?</strong><span>${escapeHtml(info.simpleAlternative)}</span></div>
    <div class="connection-footer"><span>Click either endpoint in the diagram to inspect that service.</span></div>`;
}
function renderDetails(){
  const selectedEdge=state.architecture.edges.find(edge=>edge.id===state.selectedEdge);
  const node=state.architecture.nodes.find(n=>n.id===state.selected)||state.architecture.nodes[0];
  if(selectedEdge){byId('detailsTitle').textContent='Understand this connection';byId('detailsSubtitle').textContent='Follow the request, event, or data flow between two services.';renderConnectionDetails(selectedEdge);}
  else if(node){byId('detailsTitle').textContent='Understand your building blocks';byId('detailsSubtitle').textContent='The selected service, its role, and the connections around it.';renderNodeDetails(node);}
  else return;
  byId('serviceCount').textContent=`${uniqueServices().length} services · ${state.architecture.edges.length} connections`;
  const activeNode=selectedEdge?.source||state.selected;
  byId('servicePills').innerHTML=state.architecture.nodes.map(n=>`<button class="service-pill ${n.id===activeNode?'active':''}" data-node="${escapeHtml(n.id)}">${escapeHtml(nodeLabel(n,catalog))}</button>`).join('');
  byId('servicePills').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{state.selected=b.dataset.node;state.selectedEdge=null;renderDiagram();renderDetails();}));
  byId('serviceDetail').querySelectorAll('[data-select-edge]').forEach(b=>b.addEventListener('click',()=>{state.selectedEdge=b.dataset.selectEdge;state.selected=null;renderDiagram();renderDetails();}));
}
function trimUsd(value,digits){
  return Number(value).toFixed(digits).replace(/(\.\d*?[1-9])0+$/,'$1').replace(/\.0+$/,'');
}
function formatUsd(amount){
  if(amount===null||amount===undefined||!Number.isFinite(Number(amount)))return '—';
  const value=Number(amount);
  if(Math.abs(value)>=1)return value.toFixed(2);
  if(Math.abs(value)>=0.01)return trimUsd(value,8);
  return trimUsd(value,12);
}
function formatUsdRate(amount,text){
  const numeric=Number(amount);
  if(text!==undefined&&text!==null&&String(text).trim()!==''&&Number.isFinite(numeric)){
    // Keep the AWS source precision while avoiding noisy trailing zeroes.
    return String(text).replace(/(\.\d*?[1-9])0+$/,'$1').replace(/\.0+$/,'');
  }
  return Number.isFinite(numeric)?trimUsd(numeric,12):'—';
}
function formatTierRange(value){
  return String(value).toLowerCase()==='inf'?'∞':Number(value).toLocaleString('en-US');
}
function renderCosts(){
  const amount=byId('costAmount');
  const badge=byId('estimateBadge');
  const disclaimer=byId('priceDisclaimerText');
  const refreshButton=byId('refreshPricing');
  const selectedEstimate=state.pricing?.estimates?.[state.scenario];
  byId('costVolume').textContent=scenarioInfo[state.scenario].volume;
  document.querySelectorAll('[data-scenario]').forEach(b=>b.classList.toggle('active',b.dataset.scenario===state.scenario));
  refreshButton.disabled=state.isFetchingPricing||!state.architecture;
  refreshButton.textContent=state.isFetchingPricing?'Querying AWS…':state.pricing?'Refresh live prices':'Fetch live AWS prices';

  if(!state.pricing){
    amount.innerHTML='—<span> / mo</span>';
    byId('costMeterFill').style.width='0%';
    badge.textContent=state.pricingError?'Lookup failed':'Not fetched';
    badge.className='estimate-badge';
    byId('costBreakdown').innerHTML=state.pricingError
      ?`<div class="pricing-message error">${escapeHtml(state.pricingError)}</div>`
      :'<div class="pricing-message">Fetch current AWS On-Demand list prices for this architecture. This uses the AWS Price List API, not Amazon Bedrock.</div>';
    byId('assumptionsBox').innerHTML=[scenarioInfo[state.scenario].volume,scenarioInfo[state.scenario].note,'No live AWS rates have been retrieved yet. No placeholder price is shown.','Current supported pricing covers API Gateway, Lambda, DynamoDB, S3, CloudFront, selected SNS topic/delivery dimensions, and SES after an explicit plan choice. Cognito remains excluded until its plan/sign-in allowances are resolved; EventBridge Scheduler remains excluded because no verified Price List SKU has been matched.'].map(a=>`<div><span>•</span>${escapeHtml(a)}</div>`).join('');
    disclaimer.textContent='No pricing has been fetched. Use “Fetch live AWS prices” to query the official AWS Price List for Mumbai.';
  }else if(!selectedEstimate||selectedEstimate.status==='no-rates'){
    amount.innerHTML='—<span> / mo</span>';
    byId('costMeterFill').style.width='0%';
    badge.textContent=state.pricing.stalePricing?'No matching rates · stale cache':'No matching rates';
    badge.className='estimate-badge';
    byId('costBreakdown').innerHTML='<div class="pricing-message error">The Price List API returned no matching rate for the measurable services in this architecture. No demo prices were substituted.</div>';
    const missing=selectedEstimate?.missingComponents||[];
    const unpriced=selectedEstimate?.unpricedServices||[];
    byId('assumptionsBox').innerHTML=[...(state.pricing.stalePricing?[{title:'Pricing data is stale',reason:state.pricing.pricingRefreshWarning||'AWS refresh failed; the prior retrieval timestamp is retained.'}]:[]),...unpriced.map(item=>({title:item.name,reason:item.reason})),...missing].map(item=>`<div><span>•</span>${escapeHtml(item.title)}: ${escapeHtml(item.reason)}</div>`).join('');
    disclaimer.textContent='No subtotal is available because no measurable rate matched. Check the returned AWS SKUs, exact usage-type filters and product-family selection. Permissions errors are shown separately.';
  }else{
    const estimate=selectedEstimate;
    amount.innerHTML=`$${formatUsd(estimate.knownSubtotalUsd)}<span> / mo</span>`;
    byId('costMeterFill').style.width=Math.min(100,(estimate.knownSubtotalUsd/200)*100)+'%';
    badge.textContent='AWS prices · partial subtotal';
    badge.className='estimate-badge live';
    const rows=estimate.lineItems||[];
    const rowHtml=rows.map(row=>{
      const meta=catalog[row.service]||{color:'#8793a5',name:row.service};
      const tiers=row.rateTiers||[];
      const tierText=tiers.length>1
        ?`Tiered (${tiers.length} tiers) · ${tiers.map(t=>`${formatTierRange(t.beginRange)}–${formatTierRange(t.endRange)} @ $${formatUsdRate(t.rateUsd,t.rateUsdText)}`).join('; ')}`
        :`$${formatUsdRate(row.ratePerUnit,row.ratePerUnitText)} / ${escapeHtml(row.rateUnit)}`;
      return `<div class="cost-row live-cost-row"><i class="cost-service-dot" style="background:${meta.color}"></i><span><strong>${escapeHtml(row.title)}</strong><small>${escapeHtml(row.quantity.toLocaleString('en-US'))} ${escapeHtml(row.quantityUnit)} · ${tierText}</small></span><b>$${formatUsd(row.amountUsd)}</b></div>`;
    }).join('');
    const unpriced=(estimate.unpricedServices||[]).map(item=>`<div class="cost-unpriced"><span>${escapeHtml(item.name)}</span><small>Not priced in this release</small></div>`).join('');
    const missing=(estimate.missingComponents||[]).map(item=>`<div class="cost-unpriced"><span>${escapeHtml(item.title)}</span><small>${escapeHtml(item.reason)}</small></div>`).join('');
    byId('costBreakdown').innerHTML=(rowHtml||'<div class="pricing-message">No supported line items were found.</div>')+
      ((unpriced||missing)?`<div class="pricing-subhead">Not included in the subtotal</div>${unpriced}${missing}`:'');
    const rateDetails=Object.entries(state.pricing.rateDetails||{}).filter(([,rate])=>rate).map(([key,rate])=>{const tiers=(rate.tiers||[]).map(t=>`${formatTierRange(t.beginRange)}–${formatTierRange(t.endRange)} @ $${formatUsdRate(t.rateUsd,t.rateUsdText)} / ${t.unit||rate.unit}`).join('; ');return `${key}: SKU ${rate.sku}; ${rate.usageType}; ${rate.unit}; ${tiers||`$${formatUsdRate(rate.ratePerUnit,rate.ratePerUnitText)} per listed unit`}${rate.effectiveDate?`; effective ${rate.effectiveDate}`:''}${rate.publicationDate?`; AWS catalogue published ${rate.publicationDate}`:''}.`;});
    const extraSources=[...new Set((estimate.lineItems||[]).map(row=>row.source).filter(source=>source&&source!==state.pricing.pricingSource))].map(source=>`Additional price source: ${source}.`);
    const assumptions=[...(estimate.assumptions||[]),...(estimate.notIncluded||[]).map(x=>`Not included: ${x}`),`Pricing source: ${state.pricing.pricingSource}.`,...extraSources,`Location: ${state.pricing.pricingLocation} (${state.pricing.region}).`,`Retrieved at: ${new Date(state.pricing.retrievedAt).toLocaleString()}.`,state.pricing.stalePricing?(state.pricing.pricingRefreshWarning||'AWS refresh failed; showing previously retrieved cached rates.'):state.pricing.cacheHit?'Cached AWS price lookup reused.':'Rates fetched from AWS for this lookup.',...rateDetails];
    if(state.pricing.stalePricing){badge.textContent='Cached AWS prices · stale';badge.className='estimate-badge';}
    byId('assumptionsBox').innerHTML=assumptions.map(a=>`<div><span>•</span>${escapeHtml(a)}</div>`).join('');
    disclaimer.textContent=`${state.pricing.stalePricing?'STALE PRICE DATA: the last AWS rates are shown because refresh failed. ':' '}Partial known-price subtotal. AWS Price List Query API rates are used for metered services; SES Pro/Enterprise fixed plan fees, when selected, use the AWS SES pricing page. ${estimate.unpricedServices?.length||estimate.missingComponents?.length?'Some services or cost components are excluded. ':''}Published zero-priced SKU tiers are reflected; this is not an assessment of account-specific Free Tier eligibility or promotional credits. CloudFront uses an Asia Pacific traffic assumption; other network transfer, logs, taxes and support are not fully modelled.`;
  }
}
async function fetchLivePricing(){
  if(state.isFetchingPricing||!state.architecture)return;
  state.isFetchingPricing=true;
  state.pricingError='';
  renderCosts();
  try{
    const apiBase=(window.CLOUDWISE_API_URL||'').replace(/\/$/,'');
    const endpoint=apiBase?apiBase+'/pricing':'/api/pricing';
    const plan={appName:state.architecture.appName,nodes:state.architecture.nodes,edges:state.architecture.edges,snsTopicType:state.snsTopicType,snsEndpoint:state.snsEndpoint,sesPricingPlan:state.sesPricingPlan};
    const res=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({plan,region:'ap-south-1',refresh:Boolean(state.pricing)})});
    let payload={};try{payload=await res.json();}catch{throw new Error(`AWS pricing API returned an unreadable response (${res.status}).`);}
    if(!res.ok)throw new Error(payload.message||`AWS pricing lookup failed (${res.status}).`);
    state.pricing=payload;
    updateSavedVersion();
    const estimate=payload.estimates?.[state.scenario];
    showToast(payload.stalePricing?'AWS refresh failed. Showing the last successfully retrieved rates, clearly marked as stale.':estimate?.status==='no-rates'?'AWS Price List returned no matching rates.':'AWS price data retrieved. Review the partial subtotal and exclusions.');
  }catch(error){
    console.error('CloudWise live pricing lookup failed:',error);
    if(state.pricing){state.pricing={...state.pricing,stalePricing:true,pricingRefreshWarning:`Refresh failed: ${error.message||'AWS Price List unavailable.'} Previously retrieved rates are still shown.`};}
    else state.pricingError=error.message||'Unable to retrieve AWS prices.';
    showToast(state.pricing?'Refresh failed; showing the last retrieved AWS rates.':'Live pricing lookup failed. No demo prices were used.');
  }finally{
    state.isFetchingPricing=false;
    renderCosts();
  }
}
function renderDesignChecks(){
  const box=byId('designChecks');const validation=state.architecture.validation;const coverage=state.architecture.featureCoverage;
  if(!validation&&!coverage){box.classList.add('hidden');box.innerHTML='';return;}
  const structuralEntries=[...(validation?.errors||[]).map(item=>({...item,kind:'error'})),...(validation?.warnings||[]).map(item=>({...item,kind:'warning'})),...(validation?.infos||[]).map(item=>({...item,kind:'info'}))];
  const structuralStatus=validation?.status||'review';
  const structuralLabels={passed:'STRUCTURE PASSED',review:'STRUCTURE REVIEW',invalid:'STRUCTURE INVALID'};
  const ledger=coverage?.capabilityLedger||null;
  const ledgerOpen=ledger?ledger.items.filter(item=>item.status!=='covered'):[];
  const ledgerRepairable=ledger?ledger.items.some(item=>(item.status==='missing'||item.status==='partial')&&item.repairable):false;
  let coverageStatus=coverage?.status||'not-assessed';
  if(ledger&&ledgerOpen.length)coverageStatus='review';
  else if(ledger&&coverageStatus==='not-assessed')coverageStatus='passed';
  const ledgerStatusLabel={covered:'Covered',partial:'Partial',missing:'Missing',manual:'Needs decision',unsupported:'Not supported'};
  const ledgerHtml=ledger?`<div class="capability-ledger"><div class="capability-ledger-head"><strong>Capability ledger</strong><span>${ledger.counts.covered} of ${ledger.total} covered${ledger.counts.partial?` · ${ledger.counts.partial} partial`:''}${ledger.counts.missing?` · ${ledger.counts.missing} missing`:''}${ledger.counts.manual?` · ${ledger.counts.manual} need a decision`:''}${ledger.counts.unsupported?` · ${ledger.counts.unsupported} not supported`:''}</span></div><small>All ${ledger.extractedCount} extracted capabilities were assessed${ledger.derivedCount?`, plus ${ledger.derivedCount} derived by CloudWise`:''}${ledger.droppedCapabilityCount?`. ${ledger.droppedCapabilityCount} more were not assessed (limit reached)`:''}. Covered means the diagram shows the right services and connections, not that anything is configured.</small>${ledger.items.map(item=>`<div class="ledger-row ${escapeHtml(item.status)}"><span class="ledger-status">${escapeHtml(ledgerStatusLabel[item.status]||item.status)}</span><div><strong>${escapeHtml(item.label)}${item.source==='derived'?' <em>(derived by CloudWise)</em>':item.source==='inferred'?' <em>(inferred)</em>':''}</strong><span>${escapeHtml(item.message)}</span></div></div>`).join('')}</div>`:'';
  const coverageLabels={passed:'FEATURES MAPPED',review:'GAPS TO REVIEW','not-assessed':'NOT ASSESSED'};
  const renderEntry=item=>`<div class="design-check ${item.kind||item.status||'info'}"><span class="check-mark">${item.kind==='error'||item.status==='gap'?'!':item.kind==='info'||item.status==='manual-review'?'i':'✓'}</span><div><strong>${escapeHtml(item.title||item.message||'Review item')}</strong>${item.title?`<span>${escapeHtml(item.message||'')}</span>`:''}${item.recommendation?`<span class="design-check-recommendation">${escapeHtml(item.recommendation)}</span>`:''}</div></div>`;
  const repairBlock=((coverage?.gapCount||0)>0||ledgerRepairable)?`<div class="repair-action-row"><div><strong>Want CloudWise to address these gaps?</strong><span>Apply conservative, rule-based fixes for supported gaps. This does not deploy AWS resources or call Bedrock.</span></div><button type="button" class="repair-btn" id="repairBtn" ${state.isRepairing?'disabled':''}>${state.isRepairing?'<span class="spinner"></span> Repairing…':'✧ Fix my architecture'}</button></div>`:'';
  const repairResult=state.lastRepair?`<div class="repair-result ${state.lastRepair.unresolvedItems?.length?'review':''}"><strong>${escapeHtml(state.lastRepair.message||'Architecture repair complete.')}</strong>${(state.lastRepair.changes||[]).map(change=>`<div class="repair-change"><b>${escapeHtml(change.title)}</b><span>${escapeHtml(change.message)}</span>${change.addedServices?.length?`<small>Added: ${escapeHtml(change.addedServices.map(service=>service==='scheduler'?'EventBridge Scheduler':service==='lambda (reminder worker)'?'AWS Lambda (reminder worker)':service==='s3 (upload bucket)'?'Amazon S3 (uploads)':catalog[service]?.name||service).join(', '))}</small>`:''}${change.note?`<small>${escapeHtml(change.note)}</small>`:''}</div>`).join('')}${state.lastRepair.unresolvedItems?.length?`<div class="repair-unresolved"><b>Still needs your decision</b>${state.lastRepair.unresolvedItems.map(item=>`<span>${escapeHtml(item.title)}: ${escapeHtml(item.recommendation||item.message)}</span>`).join('')}</div>`:''}<small>Automatic repair updates the diagram only. It does not create or configure AWS resources.</small></div>`:'';
  box.classList.remove('hidden');
  box.innerHTML=`<div class="design-checks-head"><span class="design-checks-title">Architecture design checks</span></div>`+
    `<section class="design-check-group"><div class="design-check-group-head"><strong>Structural integrity</strong><span class="design-checks-status ${escapeHtml(structuralStatus)}">${escapeHtml(structuralLabels[structuralStatus]||'STRUCTURE REVIEW')}</span></div>`+
    (structuralEntries.length?`<div class="design-checks-list">${structuralEntries.slice(0,5).map(renderEntry).join('')}</div>`:`<div class="design-check"><span class="check-mark">✓</span><div><strong>Core structure passed</strong>Core AWS service and connection checks passed for the current MVP catalogue.</div></div>`)+`</section>`+
    `<section class="design-check-group"><div class="design-check-group-head"><strong>Requested feature coverage</strong><span class="design-checks-status ${coverageStatus==='review'?'review':coverageStatus==='not-assessed'?'review':''}">${escapeHtml(coverageLabels[coverageStatus]||'REVIEW')}</span></div>`+
    (coverageStatus==='not-assessed'&&!ledger?`<div class="design-check info"><span class="check-mark">i</span><div><strong>No explicit feature checks were inferred</strong>Describe the main actions your users need to perform. Review the diagram manually because no specific capability could be checked automatically.</div></div>`:
      (coverage?.items?.length?`<div class="design-checks-list">${coverage.items.map(item=>renderEntry({...item,kind:item.status==='gap'?'warning':item.status==='manual-review'?'info':'success'})).join('')}</div>`:(ledger?'':`<div class="design-check"><span class="check-mark">✓</span><div><strong>No extra capability patterns detected</strong>No additional feature-specific service paths were inferred from the app description.</div></div>`)))+ledgerHtml+
    (coverage?.requiredCount?`<div class="feature-coverage-summary">${coverage.coveredCount} of ${coverage.requiredCount} detected capabilities are represented${coverage.gapCount?`; ${coverage.gapCount} gap(s)`:''}${coverage.manualReviewCount?`; ${coverage.manualReviewCount} decision(s) need clarification`:''}.</div>`:'')+`<div class="feature-coverage-note">Automated keyword-based checks are a guide, not proof that the feature is fully implemented.</div>${repairBlock}</section>${repairResult}`;
  const repairButton=byId('repairBtn');
  if(repairButton)repairButton.addEventListener('click',fixArchitecture);
}

function renderRequirements(){
  const panel=byId('requirementsPanel');
  if(!panel)return;
  const requirements=state.architecture?.requirements;
  if(!requirements||!requirements.purpose){panel.classList.add('hidden');panel.innerHTML='';return;}
  const capabilities=Array.isArray(requirements.capabilities)?requirements.capabilities:[];
  const renderList=(items,empty='None identified')=>items?.length?items.map(item=>`<span class="requirement-chip">${escapeHtml(item)}</span>`).join(''):`<span class="requirements-empty">${escapeHtml(empty)}</span>`;
  const capabilityCards=capabilities.map(item=>`<article class="requirement-card"><div class="requirement-card-top"><strong>${escapeHtml(item.label)}</strong><span class="requirement-priority ${escapeHtml(item.priority||'should-have')}">${escapeHtml((item.priority||'should-have').replace('-', ' '))}</span></div><p>${escapeHtml(item.description)}</p><div class="requirement-evidence">${item.source==='explicit'&&item.evidence?`<span class="evidence-label">FROM YOUR IDEA</span><q>${escapeHtml(item.evidence)}</q>`:'<span class="inferred-label">CloudWise inference · confirm if needed</span>'}</div>${item.serviceImplication?`<small>Architecture impact: ${escapeHtml(item.serviceImplication)}</small>`:''}</article>`).join('');
  const openQuestions=Array.isArray(requirements.openQuestions)?requirements.openQuestions:[];
  panel.classList.remove('hidden');
  panel.innerHTML=`<div class="requirements-heading"><div><div class="panel-title">What CloudWise understood</div><div class="panel-subtitle">Bedrock extracts product requirements before choosing AWS services.</div></div><span class="requirements-count">${capabilities.length} capabilities</span></div><p class="requirements-purpose">${escapeHtml(requirements.purpose)}</p>`+
    (capabilityCards?`<div class="requirements-capabilities">${capabilityCards}</div>`:'<div class="requirements-empty">No user-facing capabilities were returned. Review the submitted idea and regenerate if needed.</div>')+
    `<div class="requirements-meta-grid"><div class="requirements-meta"><strong>Users / actors</strong><div>${renderList(requirements.actors,'No specific user groups identified')}</div></div><div class="requirements-meta"><strong>Data entities</strong><div>${renderList(requirements.dataEntities,'No specific data entities identified')}</div></div><div class="requirements-meta"><strong>External integrations</strong><div>${renderList(requirements.integrations,'No external integrations identified')}</div></div><div class="requirements-meta"><strong>Constraints & assumptions</strong><div>${renderList(requirements.constraints,'No additional constraints identified')}</div></div></div>`+
    (openQuestions.length?`<div class="requirements-questions"><strong>Questions that could change the design</strong>${openQuestions.map(q=>`<div>• ${escapeHtml(q)}</div>`).join('')}</div>`:'')+
    (Array.isArray(state.architecture.serviceRecommendations)&&state.architecture.serviceRecommendations.length?`<section class="service-recommendations"><div class="service-recommendations-head"><strong>How requirements became AWS services</strong><span>Bedrock's service choices</span></div>${state.architecture.serviceRecommendations.map(rec=>{const service=catalog[rec.serviceKey];const mapped=(rec.capabilityIds||[]).map(id=>capabilities.find(cap=>cap.id===id)?.label).filter(Boolean);return `<article class="service-recommendation"><div class="service-recommendation-title"><strong>${escapeHtml(service?.name||rec.serviceName||rec.serviceKey)}</strong><span class="recommendation-necessity ${escapeHtml(rec.necessity||'recommended')}">${escapeHtml(rec.necessity||'recommended')}</span></div><p>${escapeHtml(rec.rationale||'Selected to support this architecture.')}</p>${mapped.length?`<div class="service-recommendation-mapping"><b>Supports:</b> ${mapped.map(escapeHtml).join(' · ')}</div>`:''}${rec.tradeoff?`<small><b>Trade-off:</b> ${escapeHtml(rec.tradeoff)}</small>`:''}${rec.simplerAlternative?`<small><b>Simpler option:</b> ${escapeHtml(rec.simplerAlternative)}</small>`:''}</article>`;}).join('')}</section>`:'')+
    `<div class="requirements-disclaimer">This is Bedrock's interpretation of your description, not a confirmed specification. Explicit requirements are quoted from your input; inferred items should be reviewed. Service mappings explain the model's choices; architecture checks still review the resulting graph.</div>`;
}

function renderPlan(){
  byId('appName').textContent=state.architecture.appName;byId('architectureStyle').textContent=state.architecture.architectureStyle||'Serverless-first';
  renderArchitectureActions();
  renderPricingOptions();
  renderDiagram();renderDetails();renderRequirements();renderCosts();renderDesignChecks();
  byId('learningSteps').innerHTML=(state.architecture.learningPath||[]).slice(0,4).map((s,i)=>`<div class="learning-step"><span class="step-number">0${i+1}</span><span>${escapeHtml(s)}</span></div>`).join('');
}
function renderPricingOptions(){
  const services=new Set((state.architecture?.nodes||[]).map(node=>node.service));
  const hasSns=services.has('sns');
  const hasSes=services.has('ses');
  const root=byId('pricingOptionControls');
  if(!root)return;
  byId('snsTopicTypeControl').classList.toggle('hidden',!hasSns);
  const standardTopic=state.snsTopicType==='standard';
  byId('snsEndpointControl').classList.toggle('hidden',!hasSns||!standardTopic);
  byId('sesPlanControl').classList.toggle('hidden',!hasSes);
  root.classList.toggle('hidden',!hasSns&&!hasSes);
  byId('snsTopicTypeSelect').value=state.snsTopicType;
  byId('snsEndpointSelect').value=state.snsEndpoint;
  byId('sesPlanSelect').value=state.sesPricingPlan;
}

function setIdeaFeedback(message=''){
  const box=byId('ideaFeedback');
  box.textContent=message;
  box.classList.toggle('hidden',!message);
}
function normalizeModelPlan(plan){
  if(!Array.isArray(plan.nodes)||!plan.nodes.length||!Array.isArray(plan.edges))throw new Error('Architecture response was incomplete.');
  plan.nodes=plan.nodes.map(n=>{const node={id:n.id,service:n.service||n.data?.service,detail:n.detail||n.data?.detail||''};for(const key of ['name','displayName','title','role','purpose','description','why','notes','simplerAlternative']){const value=n[key]??n.data?.[key];if(typeof value==='string')node[key]=value;}return node;}).filter(n=>catalog[n.service]);
  plan.edges=plan.edges.filter(e=>plan.nodes.some(n=>n.id===e.source)&&plan.nodes.some(n=>n.id===e.target));
  if(!plan.nodes.length)throw new Error('The model did not return supported AWS services.');
  return plan;
}
function acceptNewArchitecture(plan, idea, historyKind='generated', requirementsSpec=state.confirmedRequirements){
  state.idea=idea;state.confirmedRequirements=cloneData(requirementsSpec)||null;state.discovery=null;clearDiscoveryDraft();byId('discoveryPanel')?.classList.add('hidden');state.architecture=normalizeModelPlan(plan);state.pricing=null;state.pricingError='';state.lastRepair=null;state.selectedEdge=null;state.snsTopicType='';state.snsEndpoint='';state.sesPricingPlan='';state.selected=state.architecture.nodes.find(n=>n.service==='lambda')?.id||state.architecture.nodes.find(n=>n.service==='apigateway')?.id||state.architecture.nodes[0].id;state.zoom=1;
  renderPlan();
  if(historyKind==='generated')createSavedProject('generated');
  else appendSavedVersion(historyKind);
  renderArchitectureActions();
  const checks=state.architecture.validation||{status:'review',warningCount:0,errorCount:0};
  const coverage=state.architecture.featureCoverage||{status:'not-assessed',gapCount:0,manualReviewCount:0};
  const featureGaps=(coverage.gapCount||0)+(coverage.manualReviewCount||0);
  const needsReview=Boolean(checks.warningCount||featureGaps||coverage.status==='not-assessed');
  if(checks.status==='invalid'){showToast(`Architecture generated, but ${checks.errorCount} critical structural check(s) need review.`);byId('modeTag').innerHTML='<i></i> BEDROCK LIVE · ISSUES FOUND';}
  else if(needsReview){showToast(historyKind==='improved'?'Existing architecture improved. Some items still need review.':`Architecture ${historyKind==='regenerated'?'regenerated':'generated'}. ${featureGaps||'Some'} design item(s) need review.`);byId('modeTag').innerHTML=`<i></i> BEDROCK LIVE · REVIEW NEEDED`;}
  else{showToast(historyKind==='improved'?'Existing architecture improved and checks passed.':'Architecture generated. Structure and detected feature coverage checks passed.');byId('modeTag').innerHTML='<i></i> BEDROCK LIVE · CHECKS PASSED';}
  if(!state.lastProjectPersistence)showToast(`Architecture is ready in this tab, but browser storage failed: ${state.lastProjectSaveError}. Export or copy your result before closing.`);
}
function discoveryEndpoint(){
  const apiBase=(window.CLOUDWISE_API_URL||'').replace(/\/$/,'');
  return apiBase?apiBase+'/discover':'/api/discover';
}
function designEndpoint(){
  const apiBase=(window.CLOUDWISE_API_URL||'').replace(/\/$/,'');
  return apiBase?apiBase+'/design':'/api/design';
}
function renderDiscovery(){
  const panel=byId('discoveryPanel');
  if(!state.discovery){panel.classList.add('hidden');return;}
  panel.classList.remove('hidden');
  const messages=byId('discoveryMessages');
  messages.innerHTML=state.discovery.messages.map(item=>`<div class="discovery-bubble ${item.role==='user'?'user':'assistant'}"><span class="discovery-role">${item.role==='user'?'You':'CloudWise coach'}</span>${escapeHtml(item.content)}</div>`).join('');
  messages.scrollTop=messages.scrollHeight;
  const alert=byId('discoveryAlert');
  if(alert){const text=state.discovery.lastError||state.discovery.statusNotice||'';alert.textContent=text;alert.classList.toggle('hidden',!text);alert.classList.toggle('info',!state.discovery.lastError);}
  const review=byId('discoveryReview');
  const spec=state.discovery.spec||{};
  const readiness=state.discovery.readiness||{ready:false,blockingGaps:[],confirmedFields:0,requiredFields:6};
  const fields=[
    ['Problem / outcome','problem'],['Target users','targetUsers'],['Core capabilities','capabilities'],
    ['Main workflow','workflows'],['Data handling','dataDecision'],['Access & privacy','securityDecision'],
    ['Integrations','integrations'],['Scale','scale'],['Budget','budget'],['Constraints','constraints']
  ];
  const hasAny=fields.some(([,key])=>Array.isArray(spec[key])?spec[key].length: Boolean(spec[key]));
  if(hasAny){
    const items=fields.filter(([,key])=>Array.isArray(spec[key])?spec[key].length: Boolean(spec[key])).map(([label,key])=>{
      const value=Array.isArray(spec[key])?spec[key].join(' · '):spec[key];
      const status=(spec.acceptedAssumptions||[]).includes(key)?'accepted assumption':(spec.fieldStatus?.[key]||'unknown');
      return `<div class="discovery-spec-item"><strong>${escapeHtml(label)}</strong><p>${escapeHtml(value)}</p><small>${escapeHtml(status)}</small></div>`;
    }).join('');
    const acceptedNote=(spec.acceptedAssumptions||[]).length?'<div class="discovery-accepted-note">Accepted assumptions are based on your instruction to proceed. Review them before generating the architecture.</div>':'';
    review.innerHTML=`<div class="discovery-review-head">Requirement summary <span>${readiness.resolvedFields??readiness.confirmedFields??0}/${readiness.requiredFields||6} critical details resolved</span></div><div class="discovery-spec-grid">${items}</div>${acceptedNote}${readiness.ready?'':'<div class="discovery-blockers">Still to clarify: '+(readiness.blockingGaps||[]).map(escapeHtml).join(' · ')+'</div>'}`;
    review.classList.remove('hidden');
  }else{
    review.classList.add('hidden');review.innerHTML='';
  }
  byId('discoveryStatus').textContent=readiness.ready?'Ready for your review':state.discovery.degraded?'Local fallback · notes preserved':state.discovery.intent==='question'?'Ask a question or describe a project':`Discovery · ${readiness.resolvedFields??readiness.confirmedFields??0}/${readiness.requiredFields||6} critical details resolved`;
  byId('discoveryConfirm').disabled=!readiness.ready||state.isGenerating||state.isDiscovering;
  byId('discoverySend').disabled=state.isDiscovering||state.isGenerating;
  byId('discoveryReply').disabled=state.isDiscovering||state.isGenerating;
  byId('discoveryConfirm').textContent=state.isGenerating?'Generating architecture…':'Confirm requirements & generate ↗';
}
async function sendDiscoveryMessage(rawMessage){
  const message=String(rawMessage||'').trim();
  if(!message||!state.discovery||state.isDiscovering||state.isGenerating)return;
  const history=cloneData(state.discovery.messages);
  state.discovery.messages.push({role:'user',content:message});
  state.discovery.lastError='';state.discovery.statusNotice='';
  saveDiscoveryDraft();
  state.isDiscovering=true;renderDiscovery();
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),60000);
  try{
    const res=await fetch(discoveryEndpoint(),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({message,history,spec:state.discovery.spec||{}}),signal:controller.signal});
    let payload={};try{payload=await res.json();}catch{throw new Error(`Discovery service returned an unreadable response (${res.status}).`);}
    if(!res.ok)throw new Error(payload.message||`Requirement discovery failed (${res.status}).`);
    const wasFirstMessage=history.length===0;
    const previousIntent=state.discovery.intent;
    if(payload.intent==='project'&&!wasFirstMessage&&previousIntent!=='project'){
      state.discovery.idea=previousIntent==='question'?message:[state.discovery.idea,message].filter(Boolean).join('. ').slice(0,1200);
    }
    byId('discoveryReply').value='';
    const assistantText=[payload.message,payload.nextQuestion].filter(Boolean).join('\n\n');
    state.discovery.messages.push({role:'assistant',content:assistantText});
    state.discovery.spec=payload.spec||state.discovery.spec||{};
    state.discovery.readiness=payload.readiness||{ready:false,blockingGaps:[],confirmedFields:0,requiredFields:6};
    state.discovery.intent=payload.intent||'ambiguous';
    state.discovery.degraded=payload.degraded===true;
    state.discovery.statusNotice=payload.degraded?(payload.fallbackKind==='transient'||!payload.fallbackNotice?'Bedrock is unavailable. Local checks preserved your notes; you can keep answering or retry later.':payload.fallbackNotice):'';
    state.discovery.lastError='';
    if(state.discovery.idea.length<3&&state.discovery.intent==='project')state.discovery.idea=message;
    saveDiscoveryDraft();
    renderDiscovery();
  }catch(error){
    console.error('CloudWise discovery failed:',error);
    const last=state.discovery.messages.at(-1);
    if(last?.role==='user'&&last.content===message)state.discovery.messages.pop();
    state.discovery.lastError=error.name==='AbortError'
      ? 'The coach took too long to respond. Your answer is still in the message box and your earlier notes are unchanged. Try sending it again.'
      : `${error.message||'The discovery service is unavailable.'} Your earlier notes are unchanged. The answer remains in the message box so you can retry.`;
    if(!byId('discoveryReply').value)byId('discoveryReply').value=message;
    saveDiscoveryDraft();
    renderDiscovery();
  }finally{
    clearTimeout(timeout);
    state.isDiscovering=false;renderDiscovery();
  }
}

function startDiscovery(idea=byId('ideaInput').value, generationMode='new'){
  const trimmed=String(idea||'').trim();
  if(!trimmed){setIdeaFeedback('Start with a short description, a project idea, or a question.');return;}
  state.discovery={idea:trimmed,messages:[],spec:null,readiness:null,intent:'ambiguous',generationMode,lastError:'',statusNotice:'',degraded:false};saveDiscoveryDraft();
  setIdeaFeedback('');byId('discoveryPanel').classList.remove('hidden');
  sendDiscoveryMessage(trimmed);
}
function compactDiscoveryEvidence(spec,messages){
  const normalizeQuote=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const evidence=[...Object.values(spec?.evidence||{}),spec?.acceptedAssumptionEvidence].map(normalizeQuote).filter(Boolean);
  const chosen=[];const seen=new Set();
  for(const item of (Array.isArray(messages)?messages:[])){
    if(item?.role!=='user'||!item.content)continue;
    const content=String(item.content);const normalizedContent=normalizeQuote(content);
    if(evidence.some(quote=>normalizedContent.includes(quote))&&!seen.has(content)){chosen.push({role:'user',content});seen.add(content);}
  }
  return chosen;
}
async function confirmAndGenerate(){
  if(!state.discovery?.readiness?.ready||state.isGenerating)return;
  state.confirmedRequirements=cloneData(state.discovery.spec);
  state.confirmedDiscoveryMessages=compactDiscoveryEvidence(state.confirmedRequirements,state.discovery.messages);
  await generate(state.discovery.idea,state.discovery.generationMode||'new');
}
async function generate(idea=byId('ideaInput').value, mode='new'){
  const trimmed=String(idea||'').trim();
  if(!state.confirmedRequirements){
    startDiscovery(trimmed,mode);
    return;
  }
  if(trimmed.length>1200){setIdeaFeedback('Keep the original idea under 1,200 characters.');return;}
  setIdeaFeedback('');
  const btn=byId('generateBtn');state.isGenerating=true;btn.disabled=true;btn.innerHTML='<span class="spinner"></span><span>Generating from confirmed requirements…</span>';renderArchitectureActions();renderDiscovery();
  if(mode==='regenerate')byId('regenerateBtn').textContent='Generating alternative…';
  try{
    const res=await fetch(designEndpoint(),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({idea:trimmed,region:'ap-south-1',scenario:state.scenario,requirementsConfirmed:true,requirements:state.confirmedRequirements,discoveryMessages:state.confirmedDiscoveryMessages})});
    let payload={};try{payload=await res.json();}catch{throw new Error(`CloudWise API returned an unreadable response (${res.status}).`);}
    if(!res.ok){const error=new Error(payload.message||`CloudWise API returned ${res.status}.`);error.code=payload.code;error.status=res.status;throw error;}
    if(payload.inputAssessment?.isValidAppIdea!==true)throw new Error('The product idea was not accepted by the architecture stage. Your confirmed requirements are still available to review.');
    acceptNewArchitecture(payload,trimmed,mode==='regenerate'?'regenerated':'generated',state.confirmedRequirements);
    byId('ideaInput').value=trimmed;updateCount();
  }catch(err){
    console.error('CloudWise generation failed:',err);
    if(err.code==='REQUIREMENTS_NOT_READY'||err.code==='REQUIREMENTS_NOT_CONFIRMED'){
      showToast('Requirements need review before architecture generation.');
    }else if(err.code==='INVALID_APP_IDEA'){
      setIdeaFeedback(`${err.message||'We could not validate the project description.'} No new architecture was generated; your previous plan is unchanged.`);
      showToast('Please clarify the product purpose.');
      byId('modeTag').innerHTML='<i></i> IDEA NEEDS DETAILS';
    }else{
      showToast(err.message||'CloudWise could not generate an architecture.');
      byId('modeTag').innerHTML='<i></i> MODEL NOT READY';
    }
  }finally{
    state.isGenerating=false;btn.disabled=false;btn.innerHTML='<span>✧</span><span>Start guided discovery</span><b>→</b>';
    const regen=byId('regenerateBtn');if(regen)regen.textContent='↻ Regenerate alternative';
    renderArchitectureActions();renderDiscovery();
  }
}
async function improveExistingArchitecture(){
  if(state.isImproving||state.isGenerating||!state.architecture)return;
  if(state.architecture.generation?.provider!=='Amazon Bedrock'){showToast('Generate an AI architecture before asking CloudWise to improve it.');return;}
  if(!currentProject())createSavedProject('manual');
  const button=byId('improveBtn');state.isImproving=true;
  const previousText=button.textContent;button.disabled=true;button.textContent='Improving with Bedrock…';renderArchitectureActions();
  try{
    const apiBase=(window.CLOUDWISE_API_URL||'').replace(/\/$/,'');
    const endpoint=apiBase?apiBase+'/improve':'/api/improve';
    const res=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({idea:state.idea,plan:state.architecture,scenario:state.scenario})});
    let payload={};try{payload=await res.json();}catch{throw new Error(`CloudWise API returned an unreadable response (${res.status}).`);}
    if(!res.ok){const error=new Error(payload.message||`CloudWise improvement failed (${res.status}).`);error.code=payload.code;throw error;}
    if(payload.inputAssessment?.isValidAppIdea!==true)throw new Error('The app idea could not be confirmed. The existing architecture was kept unchanged.');
    acceptNewArchitecture(payload,state.idea,'improved',state.confirmedRequirements);
  }catch(error){
    console.error('CloudWise architecture improvement failed:',error);
    showToast(error.message||'Could not improve the existing architecture.');
  }finally{
    state.isImproving=false;button.textContent=previousText;renderArchitectureActions();
  }
}

async function fixArchitecture(){
  if(state.isRepairing||!state.architecture)return;
  const button=byId('repairBtn');
  state.isRepairing=true;
  if(button){button.disabled=true;button.innerHTML='<span class="spinner"></span> Repairing…';}
  try{
    const apiBase=(window.CLOUDWISE_API_URL||'').replace(/\/$/,'');
    const endpoint=apiBase?apiBase+'/repair':'/api/repair';
    const res=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({idea:state.idea,plan:state.architecture})});
    let payload={};try{payload=await res.json();}catch{throw new Error(`CloudWise API returned an unreadable repair response (${res.status}).`);}
    if(!res.ok||payload.ok===false)throw new Error(payload.message||`Architecture repair failed (${res.status}).`);
    if(!payload.plan||!Array.isArray(payload.plan.nodes)||!Array.isArray(payload.plan.edges))throw new Error('The repair service returned an incomplete architecture.');
    const plan=payload.plan;
    plan.nodes=plan.nodes.map(n=>{const node={id:n.id,service:n.service||n.data?.service,detail:n.detail||n.data?.detail||''};for(const key of ['name','displayName','title','role','purpose','description','why','notes','simplerAlternative']){const value=n[key]??n.data?.[key];if(typeof value==='string')node[key]=value;}return node;}).filter(n=>catalog[n.service]);
    plan.edges=plan.edges.filter(e=>plan.nodes.some(n=>n.id===e.source)&&plan.nodes.some(n=>n.id===e.target));
    state.architecture=plan;
    state.pricing=null;state.pricingError='';
    state.selectedEdge=null;
    state.lastRepair={message:payload.message,changes:payload.changes||[],unresolvedItems:payload.unresolvedItems||[]};
    if(!plan.nodes.some(n=>n.id===state.selected))state.selected=plan.nodes.find(n=>n.service==='lambda')?.id||plan.nodes[0]?.id;
    renderPlan();
    appendSavedVersion('repaired');
    const coverage=plan.featureCoverage||{};
    const structural=plan.validation||{};
    if(structural.status!=='passed'||(coverage.gapCount||0)+(coverage.manualReviewCount||0)>0)byId('modeTag').innerHTML='<i></i> AUTO-REPAIRED · REVIEW NEEDED';
    else byId('modeTag').innerHTML='<i></i> AUTO-REPAIRED · CHECKS PASSED';
    showToast(payload.message||'Architecture repair complete.');
  }catch(err){
    console.error('CloudWise architecture repair failed:',err);
    showToast(err.message||'CloudWise could not repair this architecture.');
  }finally{
    state.isRepairing=false;
    renderDesignChecks();
  }
}

async function checkBackend(){
  const apiBase=(window.CLOUDWISE_API_URL||'').replace(/\/$/,'');
  const endpoint=apiBase?apiBase+'/health':'/api/health';
  try{
    const res=await fetch(endpoint,{cache:'no-store'});
    const info=await res.json();
    if(!res.ok||!info.ok){byId('modeTag').innerHTML='<i></i> BACKEND SETUP NEEDED';return;}
    if(info.credentialsAvailable){byId('modeTag').innerHTML='<i></i> AWS CREDENTIALS READY';}
    else{byId('modeTag').innerHTML='<i></i> AWS SIGN-IN NEEDED';}
  }catch{
    byId('modeTag').innerHTML='<i></i> DEMO PREVIEW';
  }
}
function exportPlan(){const payload={...state.architecture,pricing:state.pricing||null,generatedAt:new Date().toISOString(),pricingDisclaimer:'If present, pricing is a partial on-demand subtotal from the AWS Price List Query API. It is not an invoice quote; inspect unpriced services, assumptions and exclusions.'};const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='cloudwise-architecture.json';a.click();URL.revokeObjectURL(url);showToast('Architecture JSON exported.');}
function init(){
  const stored=readProjectStore();
  state.savedProjects=stored.projects;
  if(stored.warning)showToast(stored.warning);
  state.projectId=stored.activeProjectId;
  const activeProject=state.savedProjects.find(project=>project.id===state.projectId);
  const activeVersion=activeProject?.versions.find(version=>version.id===activeProject.activeVersionId)||activeProject?.versions.at(-1);
  if(activeProject&&activeVersion){
    restoreProjectVersion(activeProject,activeVersion,{close:false,notify:false});
    byId('modeTag').innerHTML='<i></i> SAVED ARCHITECTURE';
  }else{
    state.projectId=null;state.currentVersionId=null;
    state.architecture=buildDemoArchitecture(state.idea,state.scenario);
  }
  if(restoreDiscoveryDraft()){byId('ideaInput').value=state.discovery.idea;byId('discoveryReply').value=state.discovery.replyText||'';updateCount();renderDiscovery();}
  byId('exampleList').innerHTML=examples.map((e,i)=>`<button class="example-chip" data-example="${i}"><span class="example-index index-${i}">0${i+1}</span><span>${e.label}</span><b>→</b></button>`).join('');
  byId('exampleList').querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{const e=examples[Number(b.dataset.example)];byId('ideaInput').value=e.text;updateCount();startDiscovery(e.text);}));
  updateCount();byId('ideaInput').addEventListener('input',()=>{updateCount();if(!byId('ideaFeedback').classList.contains('hidden'))setIdeaFeedback('');});
  byId('generateBtn').innerHTML='<span>✧</span><span>Start guided discovery</span><b>→</b>';
  byId('generateBtn').addEventListener('click',()=>startDiscovery(byId('ideaInput').value));
  byId('discoveryReply').addEventListener('input',saveDiscoveryDraft);
  byId('discoverySend').addEventListener('click',()=>sendDiscoveryMessage(byId('discoveryReply').value));
  byId('discoveryReply').addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();sendDiscoveryMessage(byId('discoveryReply').value);}});
  byId('discoveryConfirm').addEventListener('click',confirmAndGenerate);
  byId('discoveryClose').addEventListener('click',()=>byId('discoveryPanel').classList.add('hidden'));
  byId('regenerateBtn').addEventListener('click',()=>generate(state.idea,'regenerate'));
  byId('improveBtn').addEventListener('click',improveExistingArchitecture);
  byId('saveProjectBtn').addEventListener('click',saveCurrentProject);
  byId('savedProjectsBtn').addEventListener('click',openLibrary);
  byId('closeLibraryBtn').addEventListener('click',closeLibrary);
  byId('savedProjectsModal').querySelectorAll('[data-close-library]').forEach(el=>el.addEventListener('click',closeLibrary));
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!byId('savedProjectsModal').classList.contains('hidden'))closeLibrary();});
  byId('copyIdea').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(byId('ideaInput').value);showToast('App idea copied.');}catch{showToast('Clipboard is not available in this browser.');}});
  byId('exportBtn').addEventListener('click',exportPlan);byId('exportBlueprint').addEventListener('click',exportPlan);byId('refreshPricing').addEventListener('click',fetchLivePricing);
  byId('snsTopicTypeSelect').addEventListener('change',()=>{state.snsTopicType=byId('snsTopicTypeSelect').value;if(state.snsTopicType!=='standard')state.snsEndpoint='';renderPricingOptions();if(state.pricing)fetchLivePricing();else updateSavedVersion();});
  byId('snsEndpointSelect').addEventListener('change',()=>{state.snsEndpoint=byId('snsEndpointSelect').value;if(state.pricing)fetchLivePricing();else updateSavedVersion();});
  byId('sesPlanSelect').addEventListener('change',()=>{state.sesPricingPlan=byId('sesPlanSelect').value;if(state.pricing)fetchLivePricing();else updateSavedVersion();});
  document.querySelectorAll('[data-scenario]').forEach(b=>b.addEventListener('click',()=>{state.scenario=b.dataset.scenario;renderCosts();updateSavedVersion();}));
  byId('assumptionToggle').addEventListener('click',()=>{state.assumptionsOpen=!state.assumptionsOpen;byId('assumptionsBox').classList.toggle('hidden',!state.assumptionsOpen);byId('assumptionToggle').firstChild.textContent=state.assumptionsOpen?'Hide assumptions ':'View estimate assumptions ';byId('assumptionChevron').textContent=state.assumptionsOpen?'⌃':'⌄';});
  byId('zoomIn').addEventListener('click',()=>{state.zoom=Math.min(1.35,state.zoom+.1);byId('diagram').style.transform=`scale(${state.zoom})`;});byId('zoomOut').addEventListener('click',()=>{state.zoom=Math.max(.75,state.zoom-.1);byId('diagram').style.transform=`scale(${state.zoom})`;});byId('zoomReset').addEventListener('click',()=>{state.zoom=1;byId('diagram').style.transform='scale(1)';});
  byId('howBtn').addEventListener('click',()=>showToast('Start with a question or project idea. CloudWise clarifies and confirms key requirements before generating. Regenerate creates an alternative; Improve revises an existing architecture.'));
  byId('learningGuide').addEventListener('click',()=>showToast('A guided deployment checklist is planned for the final MVP day.'));
  renderPlan();renderLibrary();checkBackend();window.addEventListener('resize',()=>renderDiagram());
}
function updateCount(){byId('charCount').textContent=`${byId('ideaInput').value.length}/1,200`;}
init();
