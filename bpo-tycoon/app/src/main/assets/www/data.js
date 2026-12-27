/* Static game content. All client names are fictional. */
const D = {};

D.PODS_PER_FLOOR = 3;
D.TEAM_SIZE = 12;
D.MAX_OPS_FLOORS = 10;
D.SHIFTS = {
  day: { name: 'Day', from: 8, to: 17, label: '8 am to 5 pm' },
  night: { name: 'Night', from: 20, to: 5, label: '8 pm to 5 am' },
};

/* pay = cost per day in dollars */
D.ROLES = {
  som: { name: 'Senior operations manager', short: 'Sr Ops Mgr', pay: 210, hire: 2400, color: '#5b3a86' },
  mgr: { name: 'Account manager', short: 'Account Mgr', pay: 135, hire: 1400, color: '#1d3f73' },
  am: { name: 'Assistant manager', short: 'Asst Mgr', pay: 88, hire: 800, color: '#0f7c86' },
  sup: { name: 'Supervisor (team leader)', short: 'Supervisor', pay: 60, hire: 450, color: '#e2553d' },
  sme: { name: 'Subject matter expert', short: 'SME', pay: 44, hire: 300, color: '#d99a1c' },
  agent: { name: 'Agent', short: 'Agent', pay: 33, hire: 0, color: '#7c8a94' },
  staff: { name: 'Specialist', short: 'Specialist', pay: 46, hire: 350, color: '#4d7a55' },
  head: { name: 'Department head', short: 'Head', pay: 95, hire: 1000, color: '#33475b' },
};
D.LADDER = ['agent', 'sme', 'sup', 'am', 'mgr', 'som'];

/* span = how many employees one specialist can support */
D.DEPTS = {
  rec: { name: 'Recruitment', job: 'Recruiter', span: 60, does: 'Sources, screens and hires agents to fill open seats.', color: '#e2553d' },
  trn: { name: 'Training', job: 'Trainer', span: 70, does: 'Runs product and language training. Each trainer handles 10 trainees.', color: '#d99a1c' },
  hr: { name: 'Human resources', job: 'HR officer', span: 45, does: 'Holds down attrition, handles grievances and engagement.', color: '#b34a7d' },
  qa: { name: 'Quality assurance', job: 'QA analyst', span: 40, does: 'Scores calls and coaches agents. Lifts QA and CSAT.', color: '#6a57a8' },
  wfm: { name: 'Workforce management', job: 'WFM analyst', span: 55, does: 'Forecasts volume, builds schedules, controls absences.', color: '#0f7c86' },
  it: { name: 'IT and telecoms', job: 'IT engineer', span: 50, does: 'Keeps phones, PCs and links up. Prevents outages.', color: '#1d5f9e' },
  fac: { name: 'Facilities', job: 'Facilities tech', span: 45, does: 'Cleans, repairs and speeds up floor construction.', color: '#4d7a55' },
  fin: { name: 'Finance and payroll', job: 'Accountant', span: 70, does: 'Bills clients correctly and pays people on time.', color: '#33475b' },
  sec: { name: 'Compliance and security', job: 'Compliance officer', span: 70, does: 'Data privacy, audits, guards. Prevents breaches.', color: '#7a3b2e' },
  cs: { name: 'Client services', job: 'Client partner', span: 90, does: 'Finds new business, wins bids and smooths client relations.', color: '#c0683a' },
};
D.DEPT_CAP = 24;

/* curve: hourly demand shape is folded into 'swing' (how spiky demand is) */
D.INDUSTRIES = {
  telco: { name: 'Telecom', rate: 15, aht: 420, hard: 1.0, swing: 0.14, color: '#1d7fb8', work: 'Billing and network support', cert: null, sla: { sl: 80, sec: 20, x: ['aht', 'abn'] } },
  retail: { name: 'E-commerce', rate: 14, aht: 330, hard: 0.95, swing: 0.24, color: '#e07b2c', work: 'Orders, returns and refunds', cert: null, sla: { sl: 80, sec: 30, x: ['abn', 'fcr'] } },
  food: { name: 'Food delivery', rate: 13.5, aht: 260, hard: 0.92, swing: 0.28, color: '#d23f57', work: 'Rider and customer chat', cert: null, sla: { sl: 85, sec: 20, csat: -2, x: ['aht'] } },
  travel: { name: 'Travel', rate: 16.5, aht: 560, hard: 1.06, swing: 0.26, color: '#2a9d8f', work: 'Bookings and rebooking', cert: null, sla: { sl: 75, sec: 30, csat: 2, x: ['fcr'] } },
  tech: { name: 'Tech support', rate: 18.5, aht: 720, hard: 1.14, swing: 0.12, color: '#5067c5', work: 'Tier 1 and 2 troubleshooting', cert: null, sla: { sl: 75, sec: 60, x: ['fcr', 'aht'] } },
  game: { name: 'Gaming', rate: 15.5, aht: 380, hard: 0.98, swing: 0.3, color: '#8a4fbf', work: 'Player support', cert: null, sla: { sl: 70, sec: 60, csat: 2, x: ['fcr'] } },
  util: { name: 'Utilities', rate: 15, aht: 400, hard: 1.0, swing: 0.2, color: '#7d8f2f', work: 'Outage and meter calls', cert: null, sla: { sl: 80, sec: 30, x: ['abn'] } },
  mod: { name: 'Content moderation', rate: 17.5, aht: 90, hard: 1.08, swing: 0.1, color: '#5c6570', work: 'Trust and safety review', cert: null, stress: 7, sla: { sl: 85, sec: 60, csat: -4, qa: 5, x: ['attr'] } },
  bank: { name: 'Banking', rate: 21, aht: 480, hard: 1.14, swing: 0.12, color: '#1c6e4a', work: 'Cards, fraud and disputes', cert: 'pci', sla: { sl: 85, sec: 20, qa: 4, x: ['abn', 'attr'] } },
  insure: { name: 'Insurance', rate: 20, aht: 600, hard: 1.12, swing: 0.12, color: '#9a5b2b', work: 'Claims and policy service', cert: 'iso', sla: { sl: 80, sec: 30, qa: 3, x: ['fcr', 'fill'] } },
  health: { name: 'Healthcare', rate: 23, aht: 640, hard: 1.2, swing: 0.1, color: '#c24d8a', work: 'Member and provider lines', cert: 'hipaa', sla: { sl: 85, sec: 30, qa: 4, x: ['abn', 'attr'] } },
  collect: { name: 'Collections', rate: 19, aht: 300, hard: 1.1, swing: 0.12, color: '#44403c', work: 'Early-stage collections', cert: 'pci', stress: 9, sla: { sl: 75, sec: 30, csat: -5, qa: 2, x: ['aht', 'fill'] } },
};
D.CLIENTS = {
  telco: ['Lumenwave', 'Kalayo Mobile', 'Northbell', 'Fibrio'],
  retail: ['Cartlane', 'Parcel & Pine', 'Shopsari', 'Hemline'],
  food: ['Mangia Go', 'ChowDash', 'Baon Express', 'Forkful'],
  travel: ['Aerisle', 'Stayward', 'Isla Air', 'Tripwell'],
  tech: ['Nimbostack', 'Pixelforge PCs', 'Routerly', 'Homegrid'],
  game: ['Bakunawa Games', 'Loot Lantern', 'Pixel Carabao', 'Ninth Quest'],
  util: ['Brightmeter', 'AquaCivic', 'Gridline Energy', 'Clearpipe'],
  mod: ['Chirrup', 'Loopreel', 'Snapfeed Social', 'Threadhouse'],
  bank: ['Harborstone Bank', 'Cedar Union', 'Pesoline', 'Meridian Card'],
  insure: ['Oakshield', 'Saranay Life', 'Tidewater Mutual', 'Umbrella & Co'],
  health: ['Evercare Plans', 'MediBridge', 'Lakeview Health', 'CareCompass'],
  collect: ['Settlewise', 'Ledgerlane', 'Balance First', 'Duepoint'],
};

D.UPGRADES = {
  pantry: { group: 'Amenities', name: 'Full pantry', cost: 9000, up: 40, morale: 5, does: 'Hot meals at 3 am. Morale +5.' },
  quiet: { group: 'Amenities', name: 'Sleeping quarters', cost: 12000, up: 25, morale: 3, does: 'Bunks for between shifts. Morale +3, night attrition down.' },
  clinic: { group: 'Amenities', name: 'Site clinic', cost: 15000, up: 70, morale: 2, does: 'Nurse on duty. Absences down by a quarter.' },
  shuttle: { group: 'Amenities', name: 'Employee shuttle', cost: 14000, up: 90, morale: 4, does: 'Safe rides home. Morale +4, fewer typhoon no-shows.' },
  gym: { group: 'Amenities', name: 'Gym and game room', cost: 22000, up: 60, morale: 6, does: 'Morale +6.' },
  daycare: { group: 'Amenities', name: 'Daycare', cost: 30000, up: 110, morale: 5, does: 'Morale +5, attrition down.' },
  genset: { group: 'Resilience', name: 'Backup generator', cost: 20000, up: 45, does: 'Power cuts no longer stop calls.' },
  isp: { group: 'Resilience', name: 'Second fibre line', cost: 16000, up: 55, does: 'Internet failures drop by 80%.' },
  wfh: { group: 'Resilience', name: 'Work-from-home kits', cost: 28000, up: 80, morale: 3, does: 'Agents log in from home in storms. Morale +3, absences down.' },
  iso: { group: 'Certifications', name: 'ISO 27001', cost: 18000, up: 30, rep: 3, does: 'Unlocks insurance clients. Reputation +3.', needs: ['sec'] },
  pci: { group: 'Certifications', name: 'PCI-DSS', cost: 24000, up: 35, rep: 3, does: 'Unlocks banking and collections clients.', needs: ['sec', 'it'] },
  hipaa: { group: 'Certifications', name: 'HIPAA programme', cost: 32000, up: 45, rep: 4, does: 'Unlocks healthcare clients.', needs: ['sec', 'trn'] },
  copc: { group: 'Certifications', name: 'COPC standard', cost: 40000, up: 50, rep: 6, does: 'Win chance +10 points on every bid.', needs: ['qa', 'wfm'] },
  crm: { group: 'Technology', name: 'Unified agent desktop', cost: 26000, up: 60, prod: 0.05, does: 'Agent output +5%.' },
  speech: { group: 'Technology', name: 'Speech analytics', cost: 34000, up: 70, qual: 6, does: 'Every call scored. Quality +6.' },
  ai: { group: 'Technology', name: 'AI agent assist', cost: 60000, up: 140, prod: 0.09, qual: 4, does: 'Live answers on screen. Output +9%, quality +4.' },
};

D.POLICIES = {
  nd: { name: 'Night differential', opts: [
    { name: '10%', mult: 0.1, morale: -5, does: 'Legal minimum. Night crews grumble.' },
    { name: '20%', mult: 0.2, morale: 0, does: 'Industry standard.' },
    { name: '30%', mult: 0.3, morale: 5, does: 'Night shift becomes the popular shift.' }] },
  bonus: { name: 'Performance incentives', opts: [
    { name: 'None', per: 0, morale: 0, prod: 0, does: 'No extra cost.' },
    { name: 'Monthly spiffs', per: 1.5, morale: 4, prod: 0.02, does: '$1.50 per agent a day. Morale +4, output +2%.' },
    { name: 'Aggressive', per: 4, morale: 7, prod: 0.05, does: '$4 per agent a day. Morale +7, output +5%.' }] },
  src: { name: 'Hiring channel', opts: [
    { name: 'Walk-ins', flow: 1, cost: 60, skill: 0, does: '$60 a hire. Slow, average candidates.' },
    { name: 'Employee referrals', flow: 1.25, cost: 150, skill: 5, does: '$150 a hire. Better candidates.' },
    { name: 'Job fairs and ads', flow: 1.8, cost: 260, skill: 1, does: '$260 a hire. Fast.' },
    { name: 'Agency poaching', flow: 2.2, cost: 480, skill: 12, does: '$480 a hire. Fast and experienced.' }] },
  trn: { name: 'Training length', opts: [
    { name: 'Express, 2 days', days: 2, skill: 6, does: 'On the phones quickly, but green.' },
    { name: 'Standard, 4 days', days: 4, skill: 15, does: 'Product, language and nesting.' },
    { name: 'Extended, 6 days', days: 6, skill: 23, does: 'Strong agents who start later.' }] },
  share: { name: 'Seat sharing', opts: [
    { name: 'Off', does: 'Each bay hosts one team. Cleaner, costs more space.' },
    { name: 'On', does: 'Day and night teams share a bay. Double use, more wear.' }] },
};

/* contract clauses. low = smaller is better, w = weight on the relationship, pen = share of the weekly bill lost on a miss */
D.METRICS = {
  sl: { name: 'Service level', w: 1, pen: 0.05 },
  csat: { name: 'CSAT', w: 1, pen: 0.05 },
  qa: { name: 'QA score', w: 1, pen: 0.05 },
  aht: { name: 'Handle time', w: 0.6, pen: 0.03, low: true, time: true },
  abn: { name: 'Abandoned', w: 0.6, pen: 0.03, low: true },
  fcr: { name: 'First-call fix', w: 0.6, pen: 0.03 },
  attr: { name: 'Attrition', w: 0.6, pen: 0.03, low: true },
  fill: { name: 'Seats filled', w: 0.6, pen: 0.03 },
};

/* labour market: dollars a day at the start of the game; both indexes then drift upward */
D.MARKET = { living: 24, minWage: 27, step: 0.03, max: 1.6 };
D.PAY_GROUPS = {
  agent: { name: 'Agents', roles: ['agent'], show: 'agent' },
  lead: { name: 'Team leaders and managers', roles: ['sme', 'sup', 'am', 'mgr', 'som'], show: 'sup' },
  dept: { name: 'Support staff', roles: ['staff', 'head'], show: 'staff' },
};
/* per = dollars a day for each person covered */
D.BENEFITS = {
  allow: { name: 'Rice and transport allowance', per: 1.5, who: 'agent', does: 'Covers $3 of daily living costs.' },
  hmo: { name: 'Health insurance (HMO)', per: 2, who: 'all', does: 'More people accept offers. Engagement +5, fewer resignations.' },
  attend: { name: 'Perfect attendance bonus', per: 1.2, who: 'agent', does: 'Absences down by 30%.' },
  loyal: { name: 'Loyalty bonus', per: 1.6, who: 'agent', does: 'Paid each quarter to those who stay. Resignations down by 20%.' },
  career: { name: 'Career path programme', per: 0.9, who: 'all', does: 'Engagement +8. Agents learn faster.' },
  sign: { name: 'Signing bonus', hire: 120, does: '$120 for each new agent. Offer acceptance +12 points.' },
};
/* gain = engagement points, cd = days before it feels fresh again */
D.ACTIVITIES = {
  hall: { name: 'Town hall', per: 0, gain: 3, cd: 14, does: 'Free. Backfires if you pay below market.' },
  pizza: { name: 'Pizza on the floor', per: 5, gain: 4, cd: 6, does: 'Quick lift for both shifts.' },
  deco: { name: 'Bay decorating contest', per: 7, gain: 6, cd: 21, does: 'Bays compete. Tape everywhere.' },
  outreach: { name: 'Community outreach', per: 9, gain: 6, cd: 21, rep: 1, does: 'Volunteering day. Reputation +1.' },
  awards: { name: 'Recognition night', per: 13, gain: 9, cd: 21, does: 'Top agents and team leaders on stage.' },
  sport: { name: 'Sports fest', per: 16, gain: 11, cd: 28, does: 'Accounts against each other. Finance always wins.' },
  outing: { name: 'Team building at the beach', per: 28, gain: 16, cd: 35, absent: 0.05, does: 'Biggest lift. A few people miss the next shift.' },
};
D.EXITS = { pay: 'Better pay elsewhere', living: 'Cost of living', burn: 'Burnout', boss: 'Leadership', engage: 'Not engaged', night: 'Night shift', life: 'Personal reasons' };

D.TRAITS = {
  people: { name: 'People person', does: 'Team morale +6', morale: 6 },
  driver: { name: 'Numbers driver', does: 'Output +5%, morale -3', prod: 0.05, morale: -3 },
  coach: { name: 'Natural coach', does: 'Team learns 60% faster', grow: 0.6 },
  calm: { name: 'Calm under fire', does: 'Quality +5', qual: 5 },
  micro: { name: 'Micromanager', does: 'Quality +3, morale -5', qual: 3, morale: -5 },
  steady: { name: 'Steady hand', does: 'No quirks, reliable', },
};

D.NAMES = {
  first: 'Maricel,Jun,Aira,Paolo,Kristine,Renz,Joy,Mark,Liezl,Carlo,Bea,Miguel,Jessa,Anton,Trisha,Rico,Hazel,Dennis,Camille,Jerome,Nica,Allan,Grace,Vince,Rhea,Noel,Tin,Marvin,Ella,Gio,Lorna,Ken,Precious,Ian,Shiela,Arvin,Diane,Rommel,Kaye,Lester,Priya,Omar,Sofia,Daniel,Aisha,Lucas,Mei,Tomas,Fatima,Andre,Nadia,Ravi,Elena,Samir,Chloe,Diego'.split(','),
  last: 'Santos,Reyes,Cruz,Bautista,Ocampo,Garcia,Mendoza,Torres,Villanueva,Ramos,Aquino,Castillo,Flores,Navarro,Salazar,Mercado,Pascual,Soriano,Valdez,Domingo,Lim,Tan,Go,Sy,Abad,Manalo,Dizon,Lacson,Panganiban,Magsino,Khan,Silva,Patel,Costa,Haddad,Nguyen,Morales,Okafor,Rivera,Fernandez'.split(','),
};

/* first names shown with a woman's portrait; everyone else gets a man's */
D.FEMALE = new Set('Maricel,Aira,Kristine,Joy,Liezl,Bea,Jessa,Trisha,Hazel,Camille,Nica,Grace,Rhea,Tin,Ella,Lorna,Precious,Shiela,Diane,Kaye,Priya,Sofia,Aisha,Mei,Fatima,Nadia,Elena,Chloe'.split(','));

/* fx keys: cash, morale, rep, rel, absent (share out tomorrow), wear, outage (hours), skill, quit (agents) */
D.EVENTS = [
  { id: 'typhoon', title: 'Typhoon signal no. 3', text: 'Roads are flooding and the night crew is asking whether to come in. Clients still expect answered phones.', min: 5, w: 1, opts: [
    { t: 'Book hotel rooms near the site', fx: { cash: -45, per: 'head', morale: 3, absent: 0.08 } },
    { t: 'Suspend work until it passes', fx: { absent: 0.55, morale: 6, rel: -5 } },
    { t: 'Everyone reports as usual', fx: { absent: 0.3, morale: -8, rep: -2 } }] },
  { id: 'power', title: 'Grid blackout', text: 'The whole block has lost power. The phones are on battery for eleven more minutes.', min: 6, w: 1, skipIf: 'genset', opts: [
    { t: 'Rent a generator truck', fx: { cash: -3200, outage: 1 } },
    { t: 'Wait it out and notify clients', fx: { outage: 6, rel: -3 } }] },
  { id: 'net', title: 'Fibre cut on the avenue', text: 'A road crew dug through the line. Calls are dropping on every floor.', min: 6, w: 1, rareIf: 'isp', opts: [
    { t: 'Pay the carrier for emergency splicing', fx: { cash: -2400, outage: 1 } },
    { t: 'Run on pocket Wi-Fi', fx: { outage: 4, morale: -2 } }] },
  { id: 'poach', title: 'Pirated by the site next door', text: 'A competitor opened across the street and is offering signing bonuses in our own lobby.', min: 14, w: 1.1, opts: [
    { t: 'Match with retention bonuses', fx: { cash: -60, per: 'agent', morale: 5 } },
    { t: 'Let them go, we will rehire', fx: { quit: 0.1, morale: -3 } },
    { t: 'Fast-track promotions instead', fx: { quit: 0.03, morale: 2, cash: -1500 } }] },
  { id: 'visit', title: 'Surprise client visit', text: 'The client lands tomorrow with four executives and a camera. The pantry microwave is on fire.', min: 10, w: 1.3, needsClient: true, opts: [
    { t: 'Deep clean, banners and lechon', fx: { cash: -2800, rel: 9, wear: -25 } },
    { t: 'Show them a normal working day', fx: { rel: 2 } },
    { t: 'Ask to reschedule', fx: { rel: -5 } }] },
  { id: 'viral', title: 'A call went viral', text: 'An agent stayed on the line for three hours to help a widow recover her photos. It has two million views.', min: 12, w: 0.8, opts: [
    { t: 'Celebrate on the floor', fx: { cash: -800, morale: 7, rep: 3 } },
    { t: 'Turn it into a recruitment ad', fx: { cash: -1500, rep: 5 } }] },
  { id: 'rude', title: 'Bad call on social media', text: 'A recording of an agent hanging up on a customer is spreading. The client has seen it.', min: 12, w: 0.9, needsClient: true, opts: [
    { t: 'Coach the agent and call the customer', fx: { cash: -500, rel: -2, skill: 0.5 } },
    { t: 'Dismiss the agent publicly', fx: { quit: 0.01, morale: -7, rel: 2 } },
    { t: 'No comment', fx: { rel: -7, rep: -3 } }] },
  { id: 'flu', title: 'Flu season', text: 'Half of Bay 2 is coughing into their headsets.', min: 8, w: 1, opts: [
    { t: 'Free flu shots and paid sick days', fx: { cash: -25, per: 'head', absent: 0.1, morale: 4 } },
    { t: 'Hand out masks', fx: { cash: -300, absent: 0.22 } },
    { t: 'Memo: attendance is mandatory', fx: { absent: 0.3, morale: -7 } }] },
  { id: 'payroll', title: 'Payroll dispute', text: 'Night differential was computed wrong again. A long queue has formed outside Finance.', min: 8, w: 1, rareDept: 'fin', opts: [
    { t: 'Correct it today, with an apology', fx: { cash: -28, per: 'agent', morale: 3 } },
    { t: 'Adjust it next cut-off', fx: { morale: -9 } }] },
  { id: 'breach', title: 'Card numbers on a sticky note', text: 'A guard found customer card details taped under a keyboard. This must be reported.', min: 18, w: 0.8, rareDept: 'sec', opts: [
    { t: 'Report it and pay for an audit', fx: { cash: -6000, rel: -4, rep: -1 } },
    { t: 'Shred it and say nothing', fx: { rep: -9, rel: -8 } }] },
  { id: 'ghost', title: 'The ghost in the 3 am pantry', text: 'Three agents refuse to go for coffee alone. The guard has seen her too.', min: 9, w: 0.7, opts: [
    { t: 'Invite a priest to bless the site', fx: { cash: -350, morale: 5 } },
    { t: 'Install brighter lights', fx: { cash: -900, morale: 2, wear: -5 } },
    { t: 'Add her to the headcount', fx: { morale: 3, rep: 1 } }] },
  { id: 'party', title: 'Year-end party committee', text: 'The committee has submitted a budget. It includes a hologram.', min: 20, w: 0.8, opts: [
    { t: 'Approve the full budget', fx: { cash: -75, per: 'head', morale: 14 } },
    { t: 'Buffet and a raffle', fx: { cash: -30, per: 'head', morale: 6 } },
    { t: 'Potluck in the training room', fx: { morale: -3 } }] },
  { id: 'surge', title: 'Client product recall', text: 'A client has recalled its best-selling product. Call volume is about to jump.', min: 12, w: 1, needsClient: true, opts: [
    { t: 'Approve paid overtime', fx: { cash: -40, per: 'agent', rel: 6, morale: -2 } },
    { t: 'Handle it with who we have', fx: { rel: -4, morale: -5 } }] },
  { id: 'award', title: 'Industry awards night', text: 'We are shortlisted for Employer of the Year. A table costs money. So does a gown.', min: 25, w: 0.7, opts: [
    { t: 'Take a table and campaign', fx: { cash: -4000, rep: 5, morale: 4 } },
    { t: 'Send one person in a barong', fx: { cash: -400, rep: 2 } },
    { t: 'Skip it', fx: {} }] },
  { id: 'aircon', title: 'Aircon war', text: 'Bay 1 is wearing blankets. Bay 3 has brought desk fans. HR has received 41 emails.', min: 5, w: 1, rareDept: 'fac', opts: [
    { t: 'Rebalance the whole system', fx: { cash: -1800, morale: 4, wear: -10 } },
    { t: 'Issue company jackets', fx: { cash: -9, per: 'head', morale: 3 } },
    { t: 'Lock the thermostat', fx: { morale: -4 } }] },
  { id: 'absentpay', title: 'The day after payday', text: 'Attendance is looking thin. Fourteen people have the same stomach ache.', min: 7, w: 1.1, rareDept: 'wfm', opts: [
    { t: 'Offer an attendance raffle', fx: { cash: -900, absent: 0.08 } },
    { t: 'Require medical certificates', fx: { absent: 0.12, morale: -4 } },
    { t: 'Accept it', fx: { absent: 0.24 } }] },
  { id: 'romance', title: 'Floor romance', text: 'A supervisor is dating an agent on the same team. The team found out at the vending machine.', min: 10, w: 0.7, rareDept: 'hr', opts: [
    { t: 'Move one of them to another team', fx: { cash: -200, morale: 1 } },
    { t: 'Pretend not to know', fx: { morale: -4 } }] },
  { id: 'school', title: 'University partnership', text: 'The state university wants to send graduating students for internships.', min: 15, w: 0.8, opts: [
    { t: 'Fund a call simulation lab', fx: { cash: -3500, rep: 4, skill: 1 } },
    { t: 'Politely decline', fx: {} }] },
  { id: 'inspect', title: 'Labour inspection', text: 'Two inspectors are at the lobby with clipboards, asking about rest days.', min: 16, w: 0.8, rareDept: 'hr', opts: [
    { t: 'Open the books and fix the gaps', fx: { cash: -2200, morale: 3, rep: 1 } },
    { t: 'Delay them with coffee', fx: { rep: -4, cash: -500 } }] },
  { id: 'rival', title: 'Rival site raises its pay', text: 'A new center across the avenue has posted its salary offer on a billboard. It faces our smoking area.', min: 15, w: 0.9, opts: [
    { t: 'Talk to every team lead today', fx: { mkt: 0.04, eng: 3, cash: -600 } },
    { t: 'Say nothing', fx: { mkt: 0.04, eng: -4 } }] },
  { id: 'prices', title: 'Rice and fuel prices jump', text: 'Fares went up on Monday and lunch went up on Tuesday. Agents are doing the maths on their break.', min: 12, w: 0.9, opts: [
    { t: 'Give a one-time cost-of-living grant', fx: { col: 0.05, cash: -30, per: 'head', eng: 5, morale: 4 } },
    { t: 'Open a subsidised canteen for a month', fx: { col: 0.05, cash: -12, per: 'head', eng: 2 } },
    { t: 'Send a memo on budgeting', fx: { col: 0.05, eng: -5, morale: -4 } }] },
  { id: 'survey', title: 'Engagement survey is in', text: 'Three hundred comments. Most are about the lockers, the coffee and whether anyone reads these.', min: 18, w: 0.9, rareDept: 'hr', opts: [
    { t: 'Fix the top three complaints', fx: { cash: -2500, eng: 7 } },
    { t: 'Publish the results and a plan', fx: { cash: -300, eng: 3 } },
    { t: 'File it', fx: { eng: -6 } }] },
];

D.GOALS = [
  { id: 'win1', t: 'Win your first client', how: 'Open Clients, choose the open request and send a bid.', r: 2000 },
  { id: 'lead', t: 'Appoint a supervisor', how: 'Open People and fill the supervisor vacancy.', r: 1500 },
  { id: 'live', t: 'Go live with 10 agents on the phones', how: 'Recruiters and trainers need a few days. Speed time up.', r: 4000 },
  { id: 'support', t: 'Staff 6 support departments', how: 'Open Departments and hire at least one person in six of them.', r: 4000 },
  { id: 'sla', t: 'Pass a weekly business review', how: 'Meet every target on a client scorecard.', r: 5000 },
  { id: 'acc2', t: 'Run 2 accounts at once', how: 'Win another request on the Clients tab.', r: 6000 },
  { id: 'night', t: 'Run a night shift', how: 'Win a client that needs a night team.', r: 6000 },
  { id: 'floor2', t: 'Open a second operations floor', how: 'Open Site and lease the next floor.', r: 8000 },
  { id: 'hc100', t: 'Employ 100 people', how: 'More teams, more support staff.', r: 10000 },
  { id: 'eng65', t: 'Reach engagement 65 with 50 staff', how: 'Open People, then Culture. Activities, career paths and good leaders help.', r: 8000 },
  { id: 'cert', t: 'Earn a certification', how: 'Open Site, then Upgrades.', r: 8000 },
  { id: 'rep50', t: 'Reach reputation 50', how: 'Pass reviews and handle incidents well.', r: 12000 },
  { id: 'keep', t: 'Hold 90-day retention at 80% with 100 staff', how: 'Open People, then Pay. Stay close to market pay.', r: 15000 },
  { id: 'acc5', t: 'Run 5 accounts', how: 'Banking, insurance and healthcare pay best.', r: 20000 },
  { id: 'floor5', t: 'Operate 5 operations floors', how: 'Keep leasing.', r: 30000 },
  { id: 'hc300', t: 'Employ 300 people', how: 'You are now a mega-site.', r: 50000 },
];

/* how well the site is run: level 1 to 5, 3 is normal. Each process belongs to a department. */
D.PROCESSES = {
  hire: { name: 'Hiring steps', dept: 'rec', does: 'How fast applicants move from the door to an offer.' },
  sched: { name: 'Scheduling', dept: 'wfm', does: 'Output, late arrivals and absences.' },
  kb: { name: 'Knowledge base', dept: 'trn', does: 'What the site remembers when people leave.' },
  flow: { name: 'Call steps', dept: 'qa', does: 'Handle time and output on every call.' },
  ticket: { name: 'System support', dept: 'it', does: 'Output lost to slow and broken tools.' },
  pay: { name: 'Billing and payroll', dept: 'fin', does: 'Hours billed correctly, pay on time.' },
  coach: { name: 'Coaching routine', dept: 'hr', does: 'Engagement and how fast people learn.' },
};
D.FIXES = {
  quick: { name: 'Quick fix', cost: 1500, days: 5, gain: 1, slip: 0.35, does: 'Cheap and fast. One in three slips back within a month.' },
  lean: { name: 'Improvement project', cost: 4500, days: 12, gain: 1, does: 'The people who do the work redesign it. It lasts, and engagement goes up.' },
  auto: { name: 'Automate it', cost: 14000, days: 18, gain: 2, does: 'New tools do the dull parts. Two levels at once.' },
};
if (typeof globalThis !== 'undefined') globalThis.D = D;
