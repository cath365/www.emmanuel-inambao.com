export interface ProjectMedia {
  src: string
  alt: string
  caption?: string
  type?: 'photo' | 'screenshot' | 'diagram' | 'video'
  fit?: 'cover' | 'contain'
}

export interface Project {
  id: string
  title: string
  purpose: string
  image: string
  techStack: string[]
  problemSolved: string
  systemLogic: string
  outcome: string
  featured: boolean
  role?: string
  status?: string
  projectType?: string
  organization?: string
  contribution?: string
  architecture?: string[]
  highlights?: string[]
  githubUrl?: string
  liveUrl?: string
  appStoreUrl?: string
  playStoreUrl?: string
  websiteUrl?: string
  docsUrl?: string
  videoUrl?: string
  media?: ProjectMedia[]
  /** Shown in the CV PDF and /cv when true. New projects added in admin default to true. */
  cvInclude?: boolean
  /** One or two CV-style sentences, written by the AI on save and editable in admin. */
  cvSummary?: string
}

/**
 * Splits a project's media into the cover (shown in the page header) and the
 * evidence gallery. The cover is the photo matching project.image, otherwise
 * the first item if it is not a video. Videos always go to the gallery.
 */
export function splitProjectMedia(project: Pick<Project, 'image' | 'media'>): {
  cover?: ProjectMedia
  gallery: ProjectMedia[]
} {
  const media = project.media ?? []
  const stills = media.filter(item => item.type !== 'video')
  const cover =
    (project.image ? stills.find(item => item.src === project.image) : undefined) ??
    (media[0] && media[0].type !== 'video' ? media[0] : undefined)
  return { cover, gallery: media.filter(item => item !== cover) }
}

export const defaultProjects: Project[] = [
  {
    id: 'smart-cooking-oil-dispenser',
    cvInclude: true,
    cvSummary: 'Working prototype that dispenses oil by amount paid or by volume. Firmware handles flow-sensor measurement, keypad and LCD operation, operator sales tracking and recovery after power loss (NVS). It sends telemetry over GSM to a web management dashboard.',
    title: 'Smart Cooking Oil Dispenser',
    purpose: 'Automated pay-by-amount or pay-by-volume dispensing with operator accountability and cloud telemetry',
    image: '/images/projects/cooking-oil-prototype.webp',
    techStack: ['ESP32 WROOM-32D', 'Flow Sensor', 'SIM800', '4×4 Keypad', 'I2C LCD', 'Next.js', 'REST API', 'NVS'],
    problemSolved: 'Small and medium cooking-oil retailers need accurate dispensing, clear operator accountability, and reliable sales records even when internet connectivity is unstable.',
    systemLogic: 'An operator signs in with a PIN, selects an amount or target volume, and the ESP32 converts the request into a dispensing target. Flow pulses are measured continuously, the pump stops automatically at the target, and sales data is queued locally when offline before syncing to the web platform.',
    outcome: 'A working prototype architecture combining embedded control, offline recovery, operator sales tracking, telemetry, receipts and a web-management path. Field calibration and production hardening remain future work.',
    featured: true,
    role: 'Embedded Systems & Full-Stack Developer',
    status: 'Prototype / Commercial Development',
    githubUrl: 'https://github.com/cath365/Cooking-oil-dispensing.',
    projectType: 'Research & Development',
    organization: 'Independent R&D',
    contribution: 'Built and developed by me',
    architecture: ['Operator keypad + LCD', 'ESP32 control layer', 'Flow sensor + pump driver', 'Offline NVS queue', 'REST telemetry API', 'Owner dashboard'],
    highlights: ['Automatic target cut-off', 'Operator PIN verification', 'Offline-first operation', 'Sales and telemetry records'],
    media: [
      {
        src: '/images/projects/cooking-oil-prototype.webp',
        alt: 'Internal prototype of the Smart Cooking Oil Dispenser showing the embedded controller, LCD, GSM module and pump-control hardware',
        caption: 'Internal hardware prototype used to validate the embedded dispensing architecture and device integration.',
        type: 'photo',
        fit: 'cover',
      },
    ],
  },
  {
    id: 'denuel-one-pro-ai-x',
    title: 'Denuel One Pro AI X',
    purpose: 'ESP32 smart-device platform integrating touch UI, camera, GSM, Wi-Fi/Bluetooth, OTA and AI-assistant capabilities',
    image: '',
    techStack: ['ESP32', 'Touch Display', 'ESP32-CAM', 'SIM800', 'Wi-Fi', 'Bluetooth', 'OTA', 'Embedded UI'],
    problemSolved: 'Low-cost embedded devices often become isolated prototypes. This project explores how one compact platform can combine local UI, connectivity, camera, communication and AI-ready services in a maintainable embedded architecture.',
    systemLogic: 'The ESP32 runs the device interface and coordinates modular services for touch input, connectivity, camera access, GSM communication and status indicators. Features are separated so camera, calls/SMS, Wi-Fi/Bluetooth, OTA and AI-assistant integration can evolve without rewriting the entire interface.',
    outcome: 'An active R&D smart-device platform that demonstrates a reusable embedded architecture for connected products rather than a single-purpose microcontroller demo.',
    featured: false,
    role: 'Embedded Systems & Product Developer',
    status: 'Active R&D / Prototype',
    projectType: 'Research & Development',
    organization: 'Personal R&D',
    contribution: 'Built by me',
    architecture: ['Touch UI + status layer', 'ESP32 application layer', 'Wi-Fi + Bluetooth services', 'ESP32-CAM integration', 'SIM800 calls/SMS path', 'OTA + AI integration layer'],
    highlights: ['Touch UI foundation', 'Modular communications architecture', 'Camera + GSM integration path', 'OTA and AI-ready design'],
  },
  {
    id: 'smart-walking-stick',
    cvInclude: true,
    cvSummary: 'Assistive navigation for visually impaired users, designed and built alone. A camera-equipped stick with ultrasonic sensors links to a smartphone that runs AI in two tiers: fast on-device detection, with cloud AI for scene description. It gives directional guidance through a wireless headset rather than simple proximity beeps.',
    title: 'AI Smart Walking Stick',
    purpose: 'AI-assisted navigation system for visually impaired users using a camera-equipped stick, sensors, smartphone AI and headset guidance',
    image: '/images/projects/walking-stick-sensor-prototype.webp',
    techStack: ['ESP32', 'Camera', 'Ultrasonic Sensors', 'Wi-Fi/BLE', 'Mobile App', 'On-device AI', 'Cloud AI', 'Wireless Headset'],
    problemSolved: 'A basic obstacle alarm only tells a visually impaired user that something is nearby. Safer mobility requires understanding the scene, selecting a safer direction and delivering guidance without requiring the user to hold a phone visibly.',
    systemLogic: 'The stick captures sensor data and selected image frames, then sends them to the paired smartphone over local Wi-Fi or Bluetooth. The phone performs fast on-device detection and can use cloud AI for deeper scene analysis before returning spoken navigation guidance through a wireless headset.',
    outcome: 'An assistive-technology prototype architecture focused on directional guidance and safer navigation rather than simple proximity alerts.',
    featured: true,
    role: 'Robotics & IoT Engineer',
    status: 'Prototype / Active Development',
    projectType: 'Research & Development',
    organization: 'Robotix Institute',
    contribution: 'Designed and built by me',
    architecture: ['Camera + obstacle sensors on stick', 'ESP32 local communications', 'Phone app as compute bridge', 'On-device AI detection', 'Cloud AI scene analysis', 'Wireless headset guidance'],
    highlights: ['Camera remains on the stick', 'Phone acts as the compute bridge', 'Fast local detection path', 'Cloud-assisted scene reasoning'],
    media: [
      {
        src: '/images/projects/walking-stick-sensor-prototype.webp',
        alt: 'HC-SR04 ultrasonic sensor mounted on a prototype assembly for obstacle-detection testing',
        caption: 'Obstacle-detection sensor prototype detail used for ultrasonic ranging tests in the assistive-device development work.',
        type: 'photo',
        fit: 'cover',
      },
    ],
  },
  {
    id: 'the-spot-app',
    title: 'The Spot App',
    purpose: 'Production women’s-health mobile application for cycle education, tracking, phase information and administrative communication',
    image: '/images/projects/the-spot-hero.webp',
    techStack: ['React Native', 'Expo', 'Android', 'iOS', 'Google Play', 'App Store', 'Mobile UX', 'Admin Dashboard'],
    problemSolved: 'The product needed a more reliable mobile experience, clearer cycle-tracking information and a stable path to production distribution on both major mobile platforms.',
    systemLogic: 'The application combines cycle tracking and prediction, menstrual-phase education and user-facing content with an administrative communication layer. Deployment work includes production build stabilization and release workflows for Android and iOS.',
    outcome: 'A production mobile application released on Android and iOS after stabilization, deployment and product improvements.',
    featured: true,
    role: 'Mobile App & Deployment Developer',
    status: 'Production / Released',
    projectType: 'Client Project',
    organization: 'Client project',
    contribution: 'Contributed to development and deployment',
    architecture: ['Mobile application', 'Cycle tracking + prediction', 'Educational content layer', 'Admin communication workflow', 'Android release pipeline', 'iOS release pipeline'],
    highlights: ['Android production release', 'iOS production release', 'Cycle-tracking improvements', 'Admin communication workflow'],
    media: [
      {
        src: '/images/projects/the-spot-hero.webp',
        alt: 'The Spot App mobile screens showing the home, health library and period-tracking interfaces',
        caption: 'Production mobile interface showing the home, health-library and cycle-tracking flows.',
        type: 'screenshot',
        fit: 'cover',
      },
    ],
  },
  {
    id: 'denuel-dev',
    title: 'Denuel-dev Cloud Platform',
    purpose: 'A Zambia-focused platform-as-a-service control plane for application deployments and managed infrastructure',
    image: '',
    techStack: ['Next.js', 'TypeScript', 'PostgreSQL', 'Neon', 'GitHub', 'Queues', 'REST APIs', 'RBAC'],
    problemSolved: 'Local developers and teams need a simpler deployment platform with organization access control, deployment workflows, local billing concepts, and infrastructure abstractions that can grow beyond a basic hosting dashboard.',
    systemLogic: 'The control plane models organizations, projects, repositories, deployments, domains, environment variables, workloads, databases, usage records, subscriptions and audit logs. Git integration feeds deployment jobs into a queue-oriented workflow.',
    outcome: 'A modular control-plane foundation with authentication, organization RBAC, audit logging, GitHub integration, deployment APIs, queue concepts and a Lusaka region model.',
    featured: false,
    role: 'Platform Engineer',
    status: 'Active Development',
    projectType: 'Internal Project',
    organization: 'Independent product',
    contribution: 'Built and developed by me',
    architecture: ['Next.js control plane', 'RBAC + audit layer', 'GitHub integration', 'Deployment queue', 'PostgreSQL data model', 'Compute/workload abstraction'],
    highlights: ['Organization RBAC', 'Deployment API', 'ZMW billing model', 'Region model: zm-lus-1'],
  },
  {
    id: 'kulima-farm-marketplace',
    title: 'Kulima Farm Marketplace',
    purpose: 'A digital marketplace designed to help farmers publish products and connect with buyers',
    image: '/images/projects/kulima-marketplace-home.webp',
    techStack: ['Next.js', 'React', 'TypeScript', 'Responsive UI', 'Vercel', 'Marketplace UX'],
    problemSolved: 'Farmers need a low-friction way to present products online, reach more buyers, and participate in a digital marketplace without requiring complex technical setup.',
    systemLogic: 'The platform organizes farmer onboarding, product listings and buyer discovery into a mobile-friendly marketplace flow. The launch strategy prioritizes free registration to build supply and demand before introducing monetization.',
    outcome: 'A deployed marketplace product focused on Zambian agricultural commerce, farmer onboarding and future transaction-based growth.',
    featured: false,
    role: 'Product & Full-Stack Engineer',
    status: 'Deployed / Growth Stage',
    projectType: 'Production',
    organization: 'Independent product',
    contribution: 'Built and developed by me',
    architecture: ['Farmer onboarding', 'Product catalogue', 'Marketplace discovery', 'Responsive web application', 'Vercel deployment'],
    highlights: ['Farmer-first onboarding', 'Mobile-responsive experience', 'Public deployment', 'Growth-focused launch model'],
    liveUrl: 'https://kulimafarm-com.vercel.app/',
    media: [
      {
        src: '/images/projects/kulima-marketplace-home.webp',
        alt: 'Kulima Africa homepage: "Stronger farms. Fairer markets." with marketplace and platform links',
        caption: 'Public homepage of the live Kulima deployment (kulimafarm-com.vercel.app), captured on 6 December 2026.',
        type: 'screenshot',
        fit: 'cover',
      },
    ],
  },
  {
    id: 'industrial-powder-measuring-system',
    cvInclude: true,
    cvSummary: 'Fully offline ESP32 automation line: detects a container, levels the powder by vibration, measures it and sorts it as accepted or rejected with a servo. It has automatic and manual modes, session counters and CSV history, controlled from a browser page served by the ESP32.',
    title: 'Industrial Powder Measuring & Sorting System',
    purpose: 'Offline ESP32 automation for product presence detection, powder leveling, measurement and accept/reject sorting',
    image: '',
    techStack: ['ESP32', 'HC-SR04', 'L298N', 'Servo', 'Conveyor', 'Vibration Motor', 'Local Web Server', 'CSV'],
    problemSolved: 'Manual powder-level inspection is inconsistent and difficult to audit. A repeatable process is needed to detect a product, level the powder, measure it and automatically classify the result.',
    systemLogic: 'A presence sensor stops the conveyor, a vibration stage levels the powder for a fixed interval, and a second ultrasonic sensor measures the level. The controller applies acceptance thresholds, drives indicators and a reject servo, then records the cycle to the local dashboard.',
    outcome: 'An offline-first industrial prototype with automatic and manual modes, session tracking, accepted/rejected counters, CSV history and local browser control.',
    featured: false,
    role: 'Embedded Systems Engineer',
    status: 'Working Prototype',
    projectType: 'Prototype',
    organization: 'Independent R&D',
    contribution: 'Built and tested by me',
    architecture: ['Presence sensing', 'Conveyor control', '5-second leveling stage', 'Level measurement', 'Decision engine', 'Reject actuator', 'Offline dashboard'],
    highlights: ['Dual-sensor workflow', 'Automatic sorting sequence', 'Offline web dashboard', 'Exportable history'],
  },
  {
    id: 'esp32-cutter-robot',
    title: 'ESP32 Cutter Robot',
    purpose: 'Wi-Fi controlled mobile robotics platform with obstacle awareness and safety feedback',
    image: '',
    techStack: ['ESP32', 'L298N', 'Ultrasonic Sensors', 'Servo', 'LDR', 'Web UI', 'LEDs', 'Buzzer'],
    problemSolved: 'Remote mobile equipment needs reliable directional control, clear status feedback and obstacle awareness without depending on cloud connectivity.',
    systemLogic: 'The ESP32 creates a local control interface for driving and machine functions. Rear obstacle sensing protects reversing, while a front sensor can support autonomous avoidance. LEDs and buzzer patterns communicate direction and safety states.',
    outcome: 'A modular robotics control platform combining local Wi-Fi control, motor driving, obstacle detection, feedback indicators and autonomous fallback concepts.',
    featured: false,
    role: 'Robotics & Embedded Developer',
    status: 'Prototype',
    projectType: 'Educational / Prototype',
    organization: 'Independent robotics project',
    contribution: 'Built and tested by me',
    architecture: ['Local Wi-Fi control', 'ESP32 motion controller', 'Dual ultrasonic sensing', 'Servo scanning', 'Motor driver', 'LED/buzzer feedback'],
    highlights: ['Local web control', 'Rear reverse protection', 'Autonomous fallback design', 'Status lighting'],
  },
  {
    // Evidence: github.com/cath365/STEMBuild- (README, docs/MVP_VALIDATION.md)
    // and the live deployment. Limits below are the project's own documented ones.
    id: 'stembuild',
    cvInclude: true,
    cvSummary: 'Ed-tech platform that measures practical STEM skill through hardware tasks, submitted evidence and teacher-scored rubrics, with an in-browser Arduino simulator (avr8js) and an AI coach. Built alone as an MVP and checked with type-checking, linting, unit tests, a browser workflow test and a production build. Not yet piloted with a school.',
    title: 'STEMBuild: Robotics & IoT Learning Platform',
    purpose: 'Education-technology MVP that measures practical STEM skills through hardware tasks, evidence and teacher-scored rubrics, not just quiz completion',
    image: '/images/projects/stembuild-home.webp',
    techStack: ['Next.js 16', 'React 19', 'TypeScript', 'PostgreSQL', 'Prisma 7', 'Vercel Blob (private)', 'Vercel AI SDK', 'avr8js', 'PWA', 'Playwright'],
    problemSolved: 'Robotics and electronics learning is often assessed by quizzes alone, which shows whether a learner can recall a fact but not whether they can wire, program and troubleshoot a working circuit.',
    systemLogic: 'Lessons are hardware-agnostic: each lesson keeps one learning objective and has separate variants per board (Arduino Uno, Nano, ESP32, micro:bit, Pico, STM32) with their own wiring and code. Learners complete a quiz and a practical task, upload evidence privately and log troubleshooting attempts; a teacher scores the work against a rubric, and progress only advances after that assessment. An AI Lab Coach gives guidance from approved lesson content but never grades. Downloaded lessons work offline and sync on reconnect.',
    outcome: 'A working software MVP with a public deployment, validated locally on 7 October 2026 (type-check, lint, unit tests, a browser workflow and a production build). All learner activity so far is synthetic DEMO data: it has not been piloted with a school, and lesson firmware has not yet been validated on physical boards.',
    featured: true,
    role: 'Product Developer (independent)',
    status: 'MVP / Active Development',
    projectType: 'Independent Product',
    organization: 'Independent',
    contribution: 'Built and developed by me',
    architecture: ['Student, teacher and admin web app', 'Hardware-specific lesson variants', 'Quiz + practical task + private evidence', 'Teacher rubric assessment', 'Skill and progress analytics', 'Offline PWA with sync'],
    highlights: ['Multi-board lessons from one learning objective', 'Teacher-owned rubric assessment', 'Private evidence storage with file-signature checks', 'Offline lesson reading with conflict-safe sync'],
    githubUrl: 'https://github.com/cath365/STEMBuild-',
    liveUrl: 'https://stembuild.vercel.app',
    media: [
      {
        src: '/images/projects/stembuild-home.webp',
        alt: 'STEMBuild homepage: "Learn electronics and robotics by building real things", with guided projects, Maker Studio, virtual lab and 3D lab',
        caption: 'Public homepage of the live STEMBuild deployment (stembuild.vercel.app), captured on 6 December 2026.',
        type: 'screenshot',
        fit: 'cover',
      },
      {
        src: '/images/projects/stembuild-logo.png',
        alt: 'STEMBuild logo',
        caption: 'STEMBuild brand mark.',
        type: 'screenshot',
        fit: 'contain',
      },
    ],
  },
  {
    id: 'aquawatch-nrw',
    cvInclude: true,
    cvSummary: 'Architecture for measuring non-revenue water per district metered area, using flow and pressure sensing, night-flow analysis and leak prioritisation in a dashboard.',
    title: 'AI Water Leak Detection R&D (AquaWatch NRW)',
    purpose: 'Water-loss monitoring architecture for DMA-based non-revenue-water analysis and leak prioritisation',
    image: '',
    techStack: ['ESP32', 'Flow/Pressure Sensors', 'DMA Analytics', 'Next.js', 'Time-Series Data', 'Decision Engine'],
    problemSolved: 'Water utilities need better visibility into district-level losses so field teams can prioritize investigations instead of relying only on reactive leak reporting.',
    systemLogic: 'Field nodes collect measurement data, DMA inlet values are compared against consumption and expected behaviour, and an analytics layer flags abnormal patterns for investigation and reporting.',
    outcome: 'A field-to-dashboard concept covering sensing, NRW calculation, anomaly analysis, decision support and operational reporting.',
    featured: true,
    role: 'IoT Systems Architect / Technical Project Planner',
    status: 'Research & Development / Pilot Design',
    projectType: 'Research & Development',
    organization: 'R&D project',
    contribution: 'Planned and designed by me',
    architecture: ['Field sensor nodes', 'DMA ingestion', 'NRW calculation', 'Time-series analytics', 'Decision engine', 'Operations dashboard'],
    highlights: ['DMA-oriented design', 'Field IoT architecture', 'Anomaly prioritisation', 'Operational reporting'],
  },
  {
    id: 'quotation-platform',
    title: 'Astro City CRM — Quotation & Operations Platform',
    purpose: 'End-to-end business operations platform for customer management, quotations, orders, payments, receipts, reporting and administrative workflows',
    image: '/images/projects/quotation-platform-hero.webp',
    techStack: ['Next.js', 'React', 'TypeScript', 'Dashboard UI', 'Business Workflows', 'Reporting', 'Responsive Web App', 'Vercel'],
    problemSolved: 'Growing businesses lose visibility when quotations, customer records, payments, receipts, orders and follow-ups are spread across manual documents and disconnected tools.',
    systemLogic: 'The platform brings customer onboarding, products and services, quotations, discount requests, orders, invoices, receipts, payments, reporting, inventory and administration into one workspace. The dashboard surfaces revenue, outstanding balances, active orders, recent activity and sales-pipeline information, while the navigation organizes day-to-day operational workflows.',
    outcome: 'A deployed mobile-responsive CRM and quotation platform that consolidates sales and administrative workflows into a single business workspace.',
    featured: true,
    role: 'Full-Stack Systems Developer',
    status: 'Production / Deployed',
    projectType: 'Client Project',
    organization: 'Client project',
    contribution: 'Built and deployed by me',
    architecture: ['Authentication & customer onboarding', 'Customer records', 'Products & services', 'Quotation & order workflows', 'Payments, receipts & invoices', 'Reporting, inventory & administration'],
    highlights: ['Business dashboard with financial and operational summaries', 'Quotation and customer workflows', 'Payments, receipts and invoice modules', 'Sales pipeline and activity history', 'Inventory, reporting and company administration', 'Mobile-responsive workspace'],
    liveUrl: 'https://quotetion.vercel.app/',
    websiteUrl: 'https://quotetion.vercel.app/store/denuel-2',
    media: [
      {
        src: '/images/projects/quotation-platform-hero.webp',
        alt: 'Astro City CRM screens showing the login experience, business dashboard and quotation activity workspace',
        caption: 'Real production screens from the Astro City CRM quotation and business-operations platform.',
        type: 'screenshot',
        fit: 'cover',
      },
    ],
  },
  {
    id: 'constituency226',
    title: 'Constituency226 Civic Information Platform',
    purpose: 'Mobile-first civic information platform for candidate discovery, constituency information, election pages, manifesto profiles and civic education',
    image: '/images/projects/constituency226-hero.webp',
    techStack: ['Next.js', 'React', 'TypeScript', 'Responsive UI', 'Content Management', 'Search', 'Editorial Workflows', 'Vercel'],
    problemSolved: 'Public civic information can be fragmented across different sources and difficult to navigate on mobile devices. The platform needed a clear structure for discovering candidates, constituencies, election information, civic guides and related public records.',
    systemLogic: 'The platform organizes public information into candidate, constituency, election, manifesto, civic-education and development-tracking experiences. Search and mobile-first navigation help visitors move between published records, while editorial workflows support structured content presentation and source/context fields.',
    outcome: 'A deployed responsive civic-information website that turns a large set of public records and civic content into a structured, searchable user experience.',
    featured: true,
    role: 'Full-Stack Platform Developer',
    status: 'Production / Live',
    projectType: 'Production',
    organization: 'Constituency226',
    contribution: 'Contributed to platform development',
    architecture: ['Public homepage & search', 'Candidate discovery', 'Constituency navigation', 'Election & manifesto pages', 'Civic education content', 'Editorial/admin content workflows'],
    highlights: ['Mobile-first civic information layout', 'Candidate and constituency discovery', 'Election and manifesto content sections', 'Searchable published records', 'Civic education and development-tracker sections', 'Responsive design across public pages'],
    liveUrl: 'https://constituency226.org/',
    websiteUrl: 'https://constituency226.org/',
    media: [
      {
        src: '/images/projects/constituency226-hero.webp',
        alt: 'Constituency226 mobile screens showing the civic homepage, candidate discovery and manifesto information sections',
        caption: 'Real mobile screens from Constituency226 showing civic discovery, candidate information and public-information interfaces.',
        type: 'screenshot',
        fit: 'cover',
      },
    ],
  },
  {
    id: 'livestock-collar-tracker',
    title: 'Livestock Collar Tracker',
    purpose: 'Solar-assisted GPS and geofencing concept for livestock location monitoring and field alerts',
    image: '',
    techStack: ['ESP32', 'GPS', 'GSM', 'Solar Charging', 'Li-ion Battery', 'Geofencing', 'SMS Alerts'],
    problemSolved: 'Livestock owners need a practical way to monitor animal location and receive alerts when an animal leaves a defined area, especially where continuous internet access is unreliable.',
    systemLogic: 'The collar combines GPS positioning with an ESP32, local power management and cellular communication. Location data is compared with a defined geofence and an alert can be sent when the animal moves outside the permitted area.',
    outcome: 'A documented R&D concept and component architecture for a field-ready livestock tracking prototype.',
    featured: false,
    role: 'Robotics & IoT Engineer / Technical Project Planner',
    status: 'Concept / Prototype Planning',
    projectType: 'Research & Development',
    organization: 'Independent R&D',
    contribution: 'Planned and designed by me',
    architecture: ['GPS positioning', 'ESP32 control', 'Geofence logic', 'GSM alert path', 'Solar + battery power', 'Mobile monitoring concept'],
    highlights: ['Geofencing', 'SMS alert concept', 'Solar-assisted field power', 'Mobile monitoring path'],
  },
  {
    id: 'zpay',
    title: 'ZPay Fintech MVP',
    purpose: 'MVP planning for mobile-money payments, transfers, bills, airtime and QR-based merchant payments',
    image: '',
    techStack: ['Next.js', 'React Native', 'REST APIs', 'Authentication', 'Payment Integrations', 'Admin Dashboard'],
    problemSolved: 'A fintech MVP needs a clear first-release scope that can support common payment actions while keeping future bank and provider integrations modular.',
    systemLogic: 'The planned system separates consumer payment flows, merchant QR transactions, provider integrations and administrative oversight so the first release can be implemented in controlled phases.',
    outcome: 'Client-facing MVP scope, feature plan, architecture direction and phased implementation proposal.',
    featured: false,
    role: 'Full-Stack Systems Developer / Technical Project Manager',
    status: 'Client Project / MVP Planning',
    projectType: 'Client Project',
    organization: 'Client project',
    contribution: 'Planned / solution architecture',
    architecture: ['Consumer app', 'Merchant workflow', 'Payment-provider integrations', 'Admin controls', 'API layer', 'Future bank integrations'],
  },
  {
    id: 'edutrack',
    title: 'EduTrack',
    purpose: 'Client education-system planning focused on a structured digital workflow for school or learning operations',
    image: '',
    techStack: ['Next.js', 'TypeScript', 'APIs', 'Authentication', 'Admin Dashboard', 'Database Design'],
    problemSolved: 'The client needs a trustworthy implementation plan that converts education-process requirements into a structured software system.',
    systemLogic: 'The engagement is being handled as a formal client project, beginning with requirements, scope, architecture, milestones, responsibilities and implementation planning before development.',
    outcome: 'Project discovery and client-ready implementation planning in progress.',
    featured: false,
    role: 'Full-Stack Systems Developer / Technical Project Manager',
    status: 'Client Project / Planning',
    projectType: 'Client Project',
    organization: 'Client project',
    contribution: 'Planning and solution design',
    architecture: ['Requirements discovery', 'Role-based workflows', 'Application layer', 'Data model', 'Admin workflow', 'Deployment plan'],
  },
  {
    id: 'robotix-institute-digital-platform',
    title: 'Robotix Institute Digital Platform Contribution',
    purpose: 'Ongoing contribution to Robotix Institute website and digital presence alongside engineering and programme work',
    image: '',
    techStack: ['Web Development', 'Content Systems', 'Responsive UI', 'Deployment', 'Digital Platform Support'],
    problemSolved: 'The organisation needs a maintainable digital presence that communicates programmes, technical work and institutional activities clearly.',
    systemLogic: 'Website and digital-platform improvements are handled as part of broader organisational support, with changes aligned to programme communication and operational needs.',
    outcome: 'Ongoing contribution to the organisation\'s website and digital-platform improvement work.',
    featured: false,
    role: 'Full-Stack Systems Developer',
    status: 'Ongoing Contribution',
    projectType: 'Internal Project',
    organization: 'Robotix Institute',
    contribution: 'Contributed to',
    websiteUrl: 'https://robotix-institute-jade.vercel.app/',
  }
]

// Projects that have a written case study on /case-studies. Kept small and
// explicit because some slugs differ from the project id.
export const caseStudySlugByProjectId: Record<string, string> = {
  'smart-cooking-oil-dispenser': 'smart-cooking-oil-dispenser',
  'denuel-dev': 'denuel-dev',
  'kulima-farm-marketplace': 'kulima-farm-marketplace',
  'industrial-powder-measuring-system': 'industrial-powder-system',
  'smart-walking-stick': 'smart-walking-stick',
  'aquawatch-nrw': 'ai-water-leak-detection',
  'the-spot-app': 'the-spot-app',
  constituency226: 'constituency226',
}

export const legacyProjectIds = new Set([
  'smart-irrigation',
  'bottle-sorting-system',
  'oil-level-monitoring',
])

const legacyRoleByProjectId: Record<string, string> = {
  'smart-cooking-oil-dispenser': 'Lead Embedded & Full-Stack Engineer',
  'smart-walking-stick': 'IoT & Assistive Systems Developer',
  'denuel-dev': 'Founder & Platform Engineer',
  'aquawatch-nrw': 'IoT Systems Architect',
  'quotation-platform': 'Full-Stack Developer',
  'constituency226': 'Web Platform Developer',
}

export function mergeWithCurrentCatalog(data: unknown): Project[] {
  if (!Array.isArray(data)) return defaultProjects

  const incoming = data.filter(
    (item): item is Project => Boolean(item && typeof item === 'object' && 'id' in item)
  )

  const incomingById = new Map(incoming.map(project => [project.id, project]))

  const mergedCatalog = defaultProjects.map(current => {
    const saved = incomingById.get(current.id)
    if (!saved) return current

    const merged = { ...current, ...saved }
    if (legacyRoleByProjectId[current.id] && saved.role === legacyRoleByProjectId[current.id]) {
      merged.role = current.role
    }
    // "Featured" always follows the admin's saved choice. An older migration rule here reset
    // AquaWatch and Denuel One to their code defaults, so the admin could not change them.
    return merged
  })

  const catalogIds = new Set(defaultProjects.map(project => project.id))
  const customProjects = incoming.filter(
    project => !catalogIds.has(project.id) && !legacyProjectIds.has(project.id)
  )

  // Follow the order saved in admin, so a project added there (e.g. SchoolDesk) can be placed
  // among the built-in ones on the homepage. Projects not saved yet keep catalog order, after them.
  const savedPosition = new Map(incoming.map((project, index) => [project.id, index]))
  return [...mergedCatalog, ...customProjects]
    .map((project, index) => ({ project, rank: savedPosition.get(project.id) ?? incoming.length + index }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ project }) => project)
}
