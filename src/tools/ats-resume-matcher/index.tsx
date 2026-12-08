"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Briefcase,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Info,
  Loader2,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { useFileHandoff } from "@/context/FileHandoffContext";
import { cn } from "@/lib/utils";

interface TechTermSpec {
  canonical: string;
  aliases?: readonly string[];
  caseSensitive?: boolean;
}

interface ExtractedKeyword {
  term: string;
  key: string;
  count: number;
  weight: number;
  isTech: boolean;
  matchForms: string[];
}

interface SectionCheck {
  label: string;
  found: boolean;
}

interface AtsStructureAnalysis {
  structureScore: number;
  wordCount: number;
  wordCountStatus: "ideal" | "short" | "long";
  hasEmail: boolean;
  hasPhone: boolean;
  hasProfileLink: boolean;
  sections: SectionCheck[];
  sectionsFoundCount: number;
  quantifiedMatches: string[];
  hasSelectableText: boolean;
  selectableTextSource: "pdf" | "file" | "pasted";
  strongVerbsFound: string[];
  weakPhrasesFound: string[];
}

interface AtsAnalysis {
  jdStatus: "missing" | "no-keywords" | "scored";
  jobRelevanceScore: number | null;
  matched: ExtractedKeyword[];
  missing: ExtractedKeyword[];
  totalJdKeywords: number;
  structure: AtsStructureAnalysis;
}

interface RolePreset {
  id: string;
  label: string;
  description: string;
  jd: string;
}

const MIN_JD_CHARS = 20;

const ROLE_PRESETS: readonly RolePreset[] = [
  {
    id: "embedded-firmware",
    label: "Embedded / Firmware",
    description: "C/C++, STM32, ESP32, RTOS, PCB Design, UART/SPI/I2C",
    jd: `Embedded Systems & Firmware Intern

We are hiring an Electronics or Computer Engineering intern for our hardware & firmware group.

Responsibilities:
- Write bare-metal and RTOS firmware in Embedded C and C++ for STM32 and ESP32 microcontrollers.
- Implement peripheral drivers over UART, SPI, I2C, and CAN protocols with DMA and interrupt handling.
- Assist with PCB design, schematic capture in KiCad, board bring-up, and signal processing pipelines.
- Debug hardware timing issues using an Oscilloscope, Logic Analyzer, and JTAG/SWD probes.
- Maintain firmware repositories in Git on Linux and integrate ROS 2 telemetry nodes.

Requirements:
- Solid hands-on background in Embedded Systems, C++, Embedded C, RTOS (FreeRTOS), STM32, ESP32, and Linux.
- Exposure to PCB Design, Signal Processing, UART, SPI, I2C, CAN, and Git.
- Bonus: VHDL, Verilog, FPGA, Python scripting, or TCP/IP networking.`,
  },
  {
    id: "software-fullstack",
    label: "Software / Full-Stack",
    description: "TypeScript, React, Next.js, Node.js, SQL, Docker, CI/CD",
    jd: `Software & Full-Stack Engineering Intern

Join our product engineering group to ship fast, reliable web platforms.

Responsibilities:
- Build responsive web interfaces using TypeScript, React, Next.js, and Tailwind CSS.
- Design and ship REST API services in Node.js and PostgreSQL with well-indexed SQL queries.
- Write automated unit testing suites in Jest or Playwright and deploy containers with Docker.
- Automate build, lint, and release workflows using Git and CI/CD pipelines (GitHub Actions).

Qualifications:
- Proficiency in Data Structures, Algorithms, and System Design.
- Hands-on experience with TypeScript, JavaScript, React, Next.js, Node.js, REST API, PostgreSQL, SQL, Docker, Git, and CI/CD.
- Bonus: GraphQL, Redis, AWS, C#, or .NET backend exposure.`,
  },
  {
    id: "core-eie-automation",
    label: "Core EIE / Automation",
    description: "PLC, DCS, SCADA, PID Control, Instrumentation, MATLAB",
    jd: `Electronics, Instrumentation & Automation Trainee

Seeking an EIE / EEE / ECE student for industrial control and process instrumentation projects.

Responsibilities:
- Program and test PLC ladder logic, DCS control loops, and SCADA/HMI operator screens.
- Tune PID control loops and calibrate industrial sensors, transmitters, and actuators for process control.
- Configure industrial fieldbus communication over Modbus, Profibus, and OPC UA.
- Analyze sensor data and signal processing filters using MATLAB, Simulink, and LabVIEW.
- Prepare loop diagrams and electrical schematics in AutoCAD.

Qualifications:
- Coursework or lab projects in PLC, DCS, SCADA, HMI, Industrial Automation, Process Control, and Instrumentation.
- Familiarity with Control Systems, PID Control, Signal Processing, Modbus, OPC UA, MATLAB, Simulink, and AutoCAD.
- Bonus: Python data logging, Embedded Systems, or TCP/IP industrial networking.`,
  },
  {
    id: "ai-data-intern",
    label: "AI / Data Intern",
    description: "Python, Machine Learning, PyTorch, SQL, Pandas, FastAPI",
    jd: `AI & Data Science Intern

Work alongside our applied ML group on production analytics and perception models.

Responsibilities:
- Build data cleaning, feature engineering, and evaluation pipelines using Python, Pandas, NumPy, and SQL.
- Train and fine-tune Machine Learning and Deep Learning models with PyTorch and Scikit-learn.
- Prototype Computer Vision and Natural Language Processing workflows in Jupyter and OpenCV.
- Package inference services with FastAPI and Docker, tracked via Git and CI/CD.

Qualifications:
- Strong fundamentals in Data Structures, Algorithms, Statistics, and Machine Learning.
- Proficiency in Python, SQL, PyTorch, Scikit-learn, Pandas, NumPy, and Git.
- Bonus: TensorFlow, Hugging Face, Computer Vision, Natural Language Processing, FastAPI, Docker, or AWS.`,
  },
];

const SAMPLE_RESUME = `AARAV SHARMA
aarav.sharma@university.edu | +91 98765 43210 | github.com/aaravsharma | linkedin.com/in/aaravsharma

EDUCATION
B.Tech in Electronics & Computer Engineering — CGPA: 8.9/10 (2022–2026)

PROJECTS
Autonomous Campus Rover | C++, Embedded C, Python, ROS 2, STM32, RTOS, Linux
- Engineered a ROS 2 perception pipeline in C++ and Python, reducing obstacle latency by 34%.
- Developed bare-metal and FreeRTOS firmware on STM32 microcontrollers communicating over UART, SPI, and CAN at 115200 baud with 99.4% packet reliability.
- Designed a 4-layer sensor carrier board using KiCad PCB design and verified timing on an Oscilloscope.
- Automated Gazebo simulation tests in GitHub Actions CI/CD pipelines, cutting manual QA time by 3x.

CampusKit Web Utilities | TypeScript, React, Next.js, Node.js, Tailwind CSS
- Built 12 client-side student utilities using TypeScript, React, Next.js, and Tailwind CSS with 0 server uploads.
- Optimized PDF and Canvas image compression workflows, achieving 65% faster processing on mobile browsers.

EXPERIENCE
Web Developer Intern — TechClub Portal | Node.js, REST API, PostgreSQL, SQL, Git
- Implemented 8 REST API endpoints in Node.js and indexed PostgreSQL tables, improving SQL query throughput by 42%.
- Collaborated with 5 engineers using Git and Agile sprint reviews to ship 14 production releases.

SKILLS
Languages: TypeScript, JavaScript, C++, Embedded C, Python, SQL
Frameworks & Embedded: React, Next.js, Node.js, Tailwind CSS, ROS 2, STM32, RTOS, FreeRTOS, PCB Design, UART, SPI, I2C, CAN, Linux, Git, PostgreSQL, REST API, GitHub Actions, CI/CD, Data Structures, Algorithms`;

const CURATED_TECH_SPECS: readonly TechTermSpec[] = [
  // Multi-word technical phrases & bigrams
  { canonical: "Machine Learning", aliases: ["ML"] },
  { canonical: "Deep Learning", aliases: ["DL"] },
  { canonical: "Natural Language Processing", aliases: ["NLP"] },
  { canonical: "Reinforcement Learning" },
  { canonical: "Computer Vision" },
  { canonical: "Digital Signal Processing", aliases: ["DSP"] },
  { canonical: "Signal Processing" },
  { canonical: "Embedded Systems", aliases: ["Embedded System"] },
  { canonical: "Embedded Linux" },
  { canonical: "Embedded C" },
  { canonical: "PCB Design", aliases: ["PCB Layout"] },
  { canonical: "Schematic Capture" },
  { canonical: "Board Bring-Up", aliases: ["Board Bringup"] },
  { canonical: "Bare Metal", aliases: ["Bare-Metal"] },
  { canonical: "Device Drivers", aliases: ["Device Driver", "Peripheral Drivers"] },
  { canonical: "Data Structures", aliases: ["Data Structure", "DSA"] },
  { canonical: "System Design", aliases: ["Systems Design"] },
  { canonical: "Distributed Systems", aliases: ["Distributed System"] },
  { canonical: "Operating Systems", aliases: ["Operating System"] },
  { canonical: "Computer Networks", aliases: ["Computer Networking"] },
  { canonical: "Object Oriented Programming", aliases: ["OOP", "OOPS", "Object-Oriented Programming"] },
  { canonical: "Control Systems", aliases: ["Control System"] },
  { canonical: "Process Control" },
  { canonical: "Industrial Automation" },
  { canonical: "PID Control", aliases: ["PID", "PID Controller", "PID Tuning"] },
  { canonical: "Power Electronics" },
  { canonical: "Analog Electronics" },
  { canonical: "Digital Electronics" },
  { canonical: "Power Systems" },
  { canonical: "Motor Control" },
  { canonical: "Sensor Fusion" },
  { canonical: "Logic Analyzer" },
  { canonical: "Feature Engineering" },
  { canonical: "Data Science" },
  { canonical: "Data Analytics", aliases: ["Data Analysis"] },
  { canonical: "Data Engineering" },
  { canonical: "Data Visualization" },
  { canonical: "Time Series" },
  { canonical: "Neural Networks", aliases: ["Neural Network"] },
  { canonical: "Large Language Models", aliases: ["LLM", "LLMs"] },
  { canonical: "Generative AI", aliases: ["GenAI"] },
  { canonical: "Prompt Engineering" },
  { canonical: "Statistical Modeling" },
  { canonical: "A/B Testing" },
  { canonical: "Unit Testing", aliases: ["Unit Test", "Unit Tests"] },
  { canonical: "Integration Testing" },
  { canonical: "Shell Scripting", aliases: ["Bash Scripting"] },
  { canonical: "Cloud Computing" },
  { canonical: "REST API", aliases: ["RESTful API", "REST APIs", "RESTful APIs", "RESTful"] },
  { canonical: "Tailwind CSS", aliases: ["TailwindCSS", "Tailwind"] },
  { canonical: "React Native" },
  { canonical: "Spring Boot" },
  { canonical: "GitHub Actions" },
  { canonical: "GitLab CI" },
  { canonical: "Hugging Face", aliases: ["HuggingFace"] },
  { canonical: "Power BI", aliases: ["PowerBI"] },
  { canonical: "Altium Designer", aliases: ["Altium"] },
  { canonical: "OPC UA", aliases: ["OPC-UA", "OPCUA"] },
  { canonical: "Ladder Logic" },
  { canonical: "ARM Cortex" },
  { canonical: "Raspberry Pi" },
  { canonical: "ROS 2", aliases: ["ROS2", "ROS-2"] },
  { canonical: "RTL Design" },
  { canonical: "Timing Analysis" },
  { canonical: "Apache Kafka", aliases: ["Kafka"] },
  { canonical: "Apache Spark", aliases: ["PySpark", "Spark"] },

  // Punctuated / numeric / special technical tokens
  { canonical: "C++", aliases: ["CPP"] },
  { canonical: "C#", aliases: ["CSharp"] },
  { canonical: "F#" },
  { canonical: "ASP.NET" },
  { canonical: ".NET", aliases: ["DotNet", ".NET Core"] },
  { canonical: "Next.js", aliases: ["NextJS", "Next JS"] },
  { canonical: "Node.js", aliases: ["NodeJS", "Node JS"] },
  { canonical: "Vue.js", aliases: ["VueJS", "Vue"] },
  { canonical: "Express.js", aliases: ["ExpressJS", "Express"] },
  { canonical: "TCP/IP", aliases: ["TCPIP", "TCP-IP"] },
  { canonical: "CI/CD", aliases: ["CICD", "CI-CD"] },
  { canonical: "UI/UX", aliases: ["UX/UI"] },
  { canonical: "STM32" },
  { canonical: "ESP32" },
  { canonical: "ESP8266" },
  { canonical: "RS-485", aliases: ["RS485"] },
  { canonical: "RS-232", aliases: ["RS232"] },
  { canonical: "CAN-FD" },
  { canonical: "HTML5", aliases: ["HTML"] },
  { canonical: "CSS3", aliases: ["CSS"] },
  { canonical: "Scikit-learn", aliases: ["sklearn", "Scikit Learn"] },

  // Core EIE, Embedded, Hardware & Automation
  { canonical: "PLC", aliases: ["PLCs"] },
  { canonical: "DCS" },
  { canonical: "SCADA" },
  { canonical: "HMI" },
  { canonical: "RTOS", aliases: ["Real-Time Operating System"] },
  { canonical: "FreeRTOS" },
  { canonical: "Zephyr" },
  { canonical: "VHDL" },
  { canonical: "Verilog" },
  { canonical: "SystemVerilog" },
  { canonical: "FPGA", aliases: ["FPGAs"] },
  { canonical: "ASIC" },
  { canonical: "VLSI" },
  { canonical: "PCB", aliases: ["PCBs"] },
  { canonical: "Modbus", aliases: ["Modbus RTU", "Modbus TCP"] },
  { canonical: "Profibus" },
  { canonical: "Profinet" },
  { canonical: "Fieldbus" },
  { canonical: "Instrumentation" },
  { canonical: "Calibration" },
  { canonical: "Oscilloscope" },
  { canonical: "KiCad" },
  { canonical: "LTspice" },
  { canonical: "LabVIEW" },
  { canonical: "MATLAB" },
  { canonical: "Simulink" },
  { canonical: "AutoCAD" },
  { canonical: "SolidWorks" },
  { canonical: "ANSYS" },
  { canonical: "Arduino" },
  { canonical: "AVR" },
  { canonical: "UART" },
  { canonical: "SPI" },
  { canonical: "I2C", aliases: ["I²C"] },
  { canonical: "CAN", aliases: ["CAN Bus"] },
  { canonical: "PWM" },
  { canonical: "DMA" },
  { canonical: "ADC" },
  { canonical: "DAC" },
  { canonical: "JTAG" },
  { canonical: "SWD" },
  { canonical: "MQTT" },
  { canonical: "BLE", aliases: ["Bluetooth Low Energy"] },
  { canonical: "Bluetooth" },
  { canonical: "Wi-Fi", aliases: ["WiFi"] },
  { canonical: "LoRa", aliases: ["LoRaWAN"] },
  { canonical: "Ethernet" },
  { canonical: "Firmware" },
  { canonical: "Microcontrollers", aliases: ["Microcontroller", "MCU", "MCUs"] },
  { canonical: "Sensors", aliases: ["Sensor"] },
  { canonical: "Actuators", aliases: ["Actuator"] },
  { canonical: "Gazebo" },
  { canonical: "ROS" },

  // Languages, Web, Backend, Data & DevOps
  { canonical: "TypeScript" },
  { canonical: "JavaScript" },
  { canonical: "Python" },
  { canonical: "Java" },
  { canonical: "Golang", aliases: ["GoLang"] },
  { canonical: "Rust" },
  { canonical: "Kotlin" },
  { canonical: "Swift" },
  { canonical: "PHP" },
  { canonical: "Ruby" },
  { canonical: "Scala" },
  { canonical: "React", aliases: ["React.js", "ReactJS"] },
  { canonical: "Angular" },
  { canonical: "Svelte" },
  { canonical: "Redux" },
  { canonical: "GraphQL" },
  { canonical: "WebSockets", aliases: ["WebSocket"] },
  { canonical: "gRPC" },
  { canonical: "Microservices", aliases: ["Microservice"] },
  { canonical: "FastAPI" },
  { canonical: "Django" },
  { canonical: "Flask" },
  { canonical: "PostgreSQL", aliases: ["Postgres"] },
  { canonical: "MySQL" },
  { canonical: "MongoDB" },
  { canonical: "Redis" },
  { canonical: "SQLite" },
  { canonical: "Prisma" },
  { canonical: "SQL" },
  { canonical: "NoSQL" },
  { canonical: "Firebase" },
  { canonical: "Supabase" },
  { canonical: "Docker", aliases: ["Containers", "Containerization"] },
  { canonical: "Kubernetes", aliases: ["K8s"] },
  { canonical: "Terraform" },
  { canonical: "AWS", aliases: ["Amazon Web Services"] },
  { canonical: "Azure" },
  { canonical: "GCP", aliases: ["Google Cloud"] },
  { canonical: "Linux" },
  { canonical: "Bash" },
  { canonical: "Git" },
  { canonical: "DevOps" },
  { canonical: "PyTorch" },
  { canonical: "TensorFlow" },
  { canonical: "Keras" },
  { canonical: "OpenCV" },
  { canonical: "Pandas" },
  { canonical: "NumPy" },
  { canonical: "SciPy" },
  { canonical: "Matplotlib" },
  { canonical: "Seaborn" },
  { canonical: "Jupyter" },
  { canonical: "LangChain" },
  { canonical: "ONNX" },
  { canonical: "CUDA" },
  { canonical: "Airflow" },
  { canonical: "Snowflake" },
  { canonical: "Tableau" },
  { canonical: "ETL" },
  { canonical: "Statistics" },
  { canonical: "Playwright" },
  { canonical: "Cypress" },
  { canonical: "Jest" },
  { canonical: "Vitest" },
  { canonical: "PyTest" },
  { canonical: "Figma" },
  { canonical: "Agile" },
  { canonical: "Scrum" },
  { canonical: "Jira" },
  { canonical: "Algorithms", aliases: ["Algorithm"] },
];

const STOP_WORDS = new Set([
  // Common English stop words
  "a", "about", "above", "across", "after", "again", "against", "all", "almost",
  "along", "alongside", "already", "also", "although", "always", "am", "among",
  "an", "and", "another", "any", "anyone", "anything", "are", "around", "as",
  "at", "be", "because", "become", "been", "before", "being", "below", "between",
  "beyond", "both", "but", "by", "can", "cannot", "could", "did", "do", "does",
  "doing", "done", "down", "during", "each", "either", "else", "enough", "even",
  "ever", "every", "few", "first", "for", "from", "further", "get", "getting",
  "give", "given", "go", "going", "got", "had", "has", "have", "having", "he",
  "her", "here", "hers", "herself", "him", "himself", "his", "how", "however",
  "i", "if", "in", "into", "is", "it", "its", "itself", "just", "keep", "know",
  "least", "less", "let", "like", "likely", "many", "may", "me", "might", "more",
  "most", "much", "must", "my", "myself", "near", "need", "needs", "neither",
  "never", "next", "no", "non", "none", "nor", "not", "now", "of", "off",
  "often", "on", "once", "one", "only", "onto", "or", "other", "others", "our",
  "ours", "ourselves", "out", "over", "own", "per", "put", "quite", "rather",
  "really", "same", "second", "see", "seem", "several", "shall", "she", "should",
  "since", "so", "some", "someone", "something", "still", "such", "take", "than",
  "that", "the", "their", "theirs", "them", "themselves", "then", "there",
  "therefore", "these", "they", "thing", "things", "this", "those", "though",
  "through", "throughout", "to", "together", "too", "toward", "towards", "two",
  "under", "until", "up", "upon", "us", "very", "via", "want", "was", "way",
  "we", "well", "were", "what", "whatever", "when", "where", "whereas", "whether",
  "which", "while", "who", "whom", "whose", "why", "will", "with", "within",
  "without", "would", "yet", "you", "your", "yours", "yourself", "yourselves",

  // Generic HR / Job Description filler words
  "ability", "able", "academic", "acceptable", "accurate", "achieve", "active",
  "activities", "adapt", "adaptable", "added", "additional", "advanced",
  "advantage", "aligned", "ambitious", "analytical", "application",
  "applications", "applied", "apply", "approach", "appropriate", "area", "areas",
  "assist", "assisting", "associated", "attention", "attitude", "available",
  "bachelor", "bachelors", "background", "base", "based", "basic", "basics",
  "benefits", "best", "better", "big", "bonus", "bring", "broad", "btech",
  "build", "building", "business", "candidate", "candidates", "capabilities",
  "capability", "capable", "career", "challenges", "challenging", "change",
  "class", "clean", "clear", "clearly", "close", "closely", "code", "coding",
  "collaborate", "collaborating", "collaboration", "collaborative", "colleagues",
  "comfortable", "commitment", "committed", "common", "communicate",
  "communication", "company", "competitive", "complete", "complex", "computer",
  "concepts", "conduct", "confident", "configure", "consistent", "continuous",
  "contribute", "contributing", "core", "coursework", "create", "creating",
  "creative", "critical", "cross", "culture", "curious", "current", "currently",
  "customer", "customers", "cutting", "daily", "data", "day", "days", "debug",
  "debugging", "deep", "define", "degree", "deliver", "delivering", "delivery",
  "demonstrate", "demonstrated", "department", "deploy", "deployment",
  "description", "design", "designing", "desired", "detail", "detailed",
  "details", "develop", "developer", "developing", "development", "different",
  "direct", "directly", "discipline", "diverse", "document", "documentation",
  "domain", "drive", "driven", "duties", "dynamic", "eager", "edge", "education",
  "effective", "effectively", "efficiency", "efficient", "electronics",
  "emerging", "emphasis", "employee", "employer", "enable", "end", "engage",
  "engineer", "engineering", "engineers", "enhance", "enjoy", "ensure",
  "ensuring", "enthusiastic", "entry", "environment", "environments", "equal",
  "equivalent", "essential", "established", "etc", "evaluate", "evaluation",
  "excel", "excellent", "exciting", "execute", "execution", "existing", "expand",
  "expected", "experience", "experienced", "expertise", "exposure", "external",
  "familiar", "familiarity", "fast", "feature", "features", "field", "fields",
  "fine", "flexible", "focus", "focused", "follow", "following", "foundation",
  "foundational", "framework", "frameworks", "fresh", "fresher", "full",
  "function", "functional", "functions", "fundamental", "fundamentals", "future",
  "gain", "general", "global", "goal", "goals", "good", "grad", "graduate",
  "graduates", "great", "group", "grow", "growing", "growth", "guidance",
  "handle", "handling", "hands", "hardware", "help", "helping", "high", "highly",
  "hiring", "hybrid", "ideal", "ideally", "ideas", "identify", "impact",
  "implement", "implementation", "implementing", "important", "improve",
  "improvement", "improving", "include", "includes", "including", "inclusive",
  "increase", "independent", "independently", "individual", "industrial",
  "industry", "information", "initiative", "innovate", "innovation",
  "innovative", "insights", "integrate", "integrating", "integration",
  "interest", "interested", "interface", "interfaces", "intern", "internal",
  "internship", "internships", "interpersonal", "involve", "involved", "issue",
  "issues", "job", "join", "joining", "junior", "key", "knowledge", "lab", "labs",
  "language", "languages", "large", "latest", "lead", "leader", "leadership",
  "leading", "learn", "learner", "learning", "level", "levels", "library",
  "libraries", "life", "lifecycle", "location", "long", "looking", "love", "low",
  "main", "maintain", "maintaining", "maintenance", "major", "make", "making",
  "manage", "management", "managing", "master", "masters", "meaningful", "meet",
  "member", "members", "mentor", "mentorship", "methodologies", "methods",
  "mindset", "minimum", "mission", "model", "models", "modern", "module",
  "modules", "monitor", "month", "months", "motivated", "multi", "multiple",
  "must", "natural", "needed", "new", "nice", "node", "nodes", "object",
  "objective", "objectives", "offer", "office", "ongoing", "onsite", "open",
  "operate", "operating", "operation", "operational", "operations", "operator",
  "opportunities", "opportunity", "optimize", "optimizing", "order",
  "organization", "organizational", "oriented", "original", "outcomes", "output",
  "outstanding", "overall", "own", "ownership", "paced", "package", "part",
  "participate", "partner", "passion", "passionate", "people", "perform",
  "performance", "performing", "person", "personal", "pipeline", "pipelines",
  "plan", "planning", "platform", "platforms", "play", "player", "plus", "point",
  "portfolio", "position", "positions", "positive", "possible", "potential",
  "power", "practical", "practice", "practices", "prefer", "preferred",
  "prepare", "present", "presentation", "primary", "principles", "prior",
  "proactive", "problem", "problems", "process", "processes", "processing",
  "produce", "product", "production", "products", "professional", "proficiency",
  "proficient", "program", "programming", "programs", "progress", "project",
  "projects", "promote", "prototype", "proven", "provide", "providing", "public",
  "pursuing", "qualification", "qualifications", "qualified", "qualities",
  "quality", "queries", "query", "quick", "quickly", "range", "rapid", "rapidly",
  "read", "ready", "real", "record", "regular", "related", "relationship",
  "relationships", "release", "releases", "relevant", "reliability", "reliable",
  "remote", "report", "reporting", "reports", "require", "required",
  "requirement", "requirements", "research", "resolve", "resource", "resources",
  "responsibilities", "responsibility", "responsible", "responsive", "result",
  "results", "review", "reviews", "right", "rigorous", "robust", "role", "roles",
  "run", "running", "salary", "scalable", "scale", "science", "scope", "screen",
  "screens", "script", "scripting", "scripts", "search", "secure", "security",
  "seek", "seeking", "self", "senior", "sense", "service", "services", "set",
  "setting", "share", "ship", "shipping", "short", "show", "side", "significant",
  "similar", "simple", "skill", "skilled", "skills", "small", "smart", "smooth",
  "software", "solid", "solution", "solutions", "solve", "solving", "source",
  "space", "special", "specific", "stack", "stage", "stakeholder",
  "stakeholders", "standard", "standards", "start", "starter", "startup",
  "state", "status", "stay", "step", "steps", "strategy", "streamline", "strong",
  "strongly", "structure", "structured", "structures", "student", "students",
  "studies", "study", "style", "subject", "success", "successful", "suite",
  "suites", "summary", "support", "supporting", "system", "systems", "talent",
  "target", "task", "tasks", "team", "teams", "teamwork", "tech", "technical",
  "techniques", "technologies", "technology", "term", "terms", "test", "testing",
  "tests", "think", "thinker", "thinking", "thorough", "thrive", "time",
  "timelines", "timely", "timing", "title", "today", "tool", "tooling", "tools",
  "top", "track", "tracked", "train", "trainee", "training", "translate",
  "troubleshoot", "troubleshooting", "true", "tune", "tuning", "type", "types",
  "understand", "understanding", "unique", "unit", "units", "university",
  "update", "updates", "upgrade", "usage", "use", "used", "user", "users",
  "uses", "using", "utilize", "value", "values", "various", "verbal", "verify",
  "version", "vision", "web", "week", "weeks", "wide", "willing", "willingness",
  "work", "worked", "workflow", "workflows", "working", "workplace", "works",
  "world", "write", "writing", "written", "year", "years",
]);

const STRONG_ACTION_VERBS = [
  "accelerated",
  "architected",
  "automated",
  "built",
  "calibrated",
  "configured",
  "created",
  "cut",
  "debugged",
  "delivered",
  "deployed",
  "designed",
  "developed",
  "engineered",
  "enhanced",
  "implemented",
  "improved",
  "increased",
  "integrated",
  "launched",
  "led",
  "migrated",
  "optimized",
  "orchestrated",
  "programmed",
  "published",
  "reduced",
  "refactored",
  "scaled",
  "shipped",
  "spearheaded",
  "streamlined",
  "tuned",
  "verified",
];

const WEAK_PHRASES = [
  "responsible for",
  "helped with",
  "worked on",
  "assisted with",
  "duties included",
  "tasked with",
  "involved in",
  "participated in",
];

const NON_STEMMED_TECH = new Set([
  "ansys",
  "aws",
  "bash",
  "can",
  "css",
  "css3",
  "dcs",
  "devops",
  "express",
  "freertos",
  "ios",
  "js",
  "keras",
  "kubernetes",
  "linux",
  "modbus",
  "nextjs",
  "nodejs",
  "nosql",
  "pandas",
  "plc",
  "postgres",
  "profibus",
  "redis",
  "ros",
  "rtos",
  "scada",
  "sql",
  "unix",
  "vhdl",
  "vlsi",
]);

const KNOWN_SLASH_TOKENS = new Set([
  "ci/cd",
  "tcp/ip",
  "ui/ux",
  "ux/ui",
  "i/o",
  "ac/dc",
  "a/b",
  "cad/cam",
]);

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeStem(word: string): string {
  const lower = word.toLowerCase().replace(/[-_]+/g, " ").trim();
  if (lower.includes(" ")) {
    return lower
      .split(/\s+/)
      .map((part) => normalizeStem(part))
      .join(" ");
  }
  if (
    lower.length <= 3 ||
    NON_STEMMED_TECH.has(lower) ||
    /[0-9+#./]/.test(lower)
  ) {
    return lower;
  }
  if (lower.endsWith("ies") && lower.length > 4) {
    return `${lower.slice(0, -3)}y`;
  }
  if (/(?:ches|shes|xes|zes|sses)$/.test(lower) && lower.length > 5) {
    return lower.slice(0, -2);
  }
  if (
    lower.endsWith("s") &&
    !/(?:ss|us|is|os|ics)$/.test(lower) &&
    lower.length > 4
  ) {
    return lower.slice(0, -1);
  }
  return lower;
}

function createBoundaryPattern(term: string, caseSensitive = false): RegExp {
  const escaped = escapeRegex(term)
    .replace(/\\ /g, "[\\s-]+")
    .replace(/\s+/g, "[\\s-]+");
  return new RegExp(
    `(?<![A-Za-z0-9+#.])${escaped}(?![A-Za-z0-9+#]|\\.[A-Za-z0-9])`,
    caseSensitive ? "g" : "gi"
  );
}

function countPatternMatches(text: string, pattern: RegExp): number {
  const matches = text.match(pattern);
  return matches ? matches.length : 0;
}

function extractStandaloneCLang(text: string): number {
  const pattern =
    /(?<![A-Za-z0-9+#.-])(?<!(?:Grade|Option|Section|Class|Type|Part|Track|Group|Level|USB|Vitamin)\s)C(?![A-Za-z0-9+#.])(?=\s*(?:[,/&)]|\b(?:and|or|programming|language|firmware)\b))/g;
  return countPatternMatches(text, pattern);
}

function buildNormalizedWordSet(text: string): Set<string> {
  const result = new Set<string>();
  const rawTokens =
    text.match(
      /(?:\.[A-Za-z][A-Za-z0-9+#.-]*|[A-Za-z][A-Za-z0-9+#./-]*[A-Za-z0-9+#]|[A-Za-z][+#]{1,2})/g
    ) ?? [];

  for (const raw of rawTokens) {
    const cleaned = raw.replace(/^[-]+|[.,-]+$/g, "");
    if (!cleaned) continue;
    const lower = cleaned.toLowerCase();

    if (lower.includes("/") && !KNOWN_SLASH_TOKENS.has(lower)) {
      for (const piece of lower.split("/")) {
        const sub = piece.replace(/^[-]+|[.,-]+$/g, "");
        if (sub.length >= 2) {
          result.add(sub);
          result.add(normalizeStem(sub));
        }
      }
      continue;
    }

    result.add(lower);
    result.add(normalizeStem(lower));

    if (lower.includes("-")) {
      const spaced = lower.replace(/-/g, " ");
      result.add(spaced);
      result.add(normalizeStem(spaced));
      for (const piece of lower.split("-")) {
        if (piece.length >= 2) {
          result.add(piece);
          result.add(normalizeStem(piece));
        }
      }
    }
  }

  return result;
}

function normalizeForPhraseSearch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ");
}

function extractJdKeywords(jdText: string): ExtractedKeyword[] {
  const foundMap = new Map<string, ExtractedKeyword>();
  let residual = jdText;

  // 1. Match curated multi-word phrases & technical tokens (longest form first)
  const formEntries: Array<{
    form: string;
    spec: TechTermSpec;
  }> = [];

  for (const spec of CURATED_TECH_SPECS) {
    formEntries.push({ form: spec.canonical, spec });
    if (spec.aliases) {
      for (const alias of spec.aliases) {
        formEntries.push({ form: alias, spec });
      }
    }
  }

  formEntries.sort((a, b) => b.form.length - a.form.length);

  for (const { form, spec } of formEntries) {
    const pattern = createBoundaryPattern(form, Boolean(spec.caseSensitive));
    const count = countPatternMatches(residual, pattern);
    if (count > 0) {
      const key = spec.canonical.toLowerCase();
      const existing = foundMap.get(key);
      if (existing) {
        existing.count += count;
      } else {
        foundMap.set(key, {
          term: spec.canonical,
          key,
          count,
          weight: 2,
          isTech: true,
          matchForms: [spec.canonical, ...(spec.aliases ?? [])],
        });
      }
      residual = residual.replace(pattern, " ");
    }
  }

  // Handle standalone "C" programming language safely (e.g., "C/C++", "C, Python")
  const standaloneCCount = extractStandaloneCLang(residual);
  if (standaloneCCount > 0 && !foundMap.has("embedded c")) {
    foundMap.set("c", {
      term: "C",
      key: "c",
      count: standaloneCCount,
      weight: 2,
      isTech: true,
      matchForms: ["C"],
    });
  }

  // 2. Extract repeated meaningful bigrams from residual JD text
  const bigramFreq = new Map<string, { display: string; count: number }>();
  const sentences = residual.split(/[\n\r.;:!?()[\]{}]+/);
  for (const sentence of sentences) {
    const words =
      sentence
        .match(/[A-Za-z][A-Za-z0-9+#.-]*/g)
        ?.map((w) => w.replace(/^[.-]+|[.-]+$/g, ""))
        .filter((w) => w.length >= 2) ?? [];

    for (let i = 0; i < words.length - 1; i++) {
      const first = words[i];
      const second = words[i + 1];
      const firstLower = first.toLowerCase();
      const secondLower = second.toLowerCase();
      if (
        STOP_WORDS.has(firstLower) ||
        STOP_WORDS.has(secondLower) ||
        /^\d+$/.test(first) ||
        /^\d+$/.test(second)
      ) {
        continue;
      }
      const key = `${normalizeStem(firstLower)} ${normalizeStem(secondLower)}`;
      if (foundMap.has(key)) continue;
      const existing = bigramFreq.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        bigramFreq.set(key, { display: `${first} ${second}`, count: 1 });
      }
    }
  }

  for (const [key, entry] of bigramFreq.entries()) {
    if (entry.count >= 2 && !foundMap.has(key)) {
      foundMap.set(key, {
        term: entry.display,
        key,
        count: entry.count,
        weight: 1.5,
        isTech: false,
        matchForms: [entry.display, key],
      });
    }
  }

  // 3. Extract remaining meaningful single technical/domain tokens from residual text
  const tokenMatches =
    residual.match(
      /(?:\.[A-Za-z][A-Za-z0-9+#.-]*|[A-Za-z][A-Za-z0-9+#./-]*[A-Za-z0-9+#]|[A-Za-z][+#]{1,2})/g
    ) ?? [];
  const freqMap = new Map<
    string,
    { display: string; count: number; looksTech: boolean }
  >();

  for (const rawToken of tokenMatches) {
    const pieces =
      rawToken.includes("/") && !KNOWN_SLASH_TOKENS.has(rawToken.toLowerCase())
        ? rawToken.split("/")
        : [rawToken];

    for (const piece of pieces) {
      const cleaned = piece.replace(/^[-]+|[.,-]+$/g, "");
      if (cleaned.length < 2) continue;
      if (/^\d+$/.test(cleaned)) continue;

      const lower = cleaned.toLowerCase();
      const stem = normalizeStem(lower);
      if (STOP_WORDS.has(lower) || STOP_WORDS.has(stem)) continue;
      if (foundMap.has(lower) || foundMap.has(stem)) continue;

      const looksTech =
        /[A-Z]{2,}/.test(cleaned) ||
        /[0-9+#./]/.test(cleaned) ||
        cleaned.includes("-");

      const existing = freqMap.get(stem);
      if (existing) {
        existing.count += 1;
        existing.looksTech = existing.looksTech || looksTech;
      } else {
        freqMap.set(stem, {
          display: cleaned,
          count: 1,
          looksTech,
        });
      }
    }
  }

  for (const [stemKey, entry] of freqMap.entries()) {
    if (foundMap.has(stemKey)) continue;
    // Keep technical-looking tokens (acronyms, versioned/punctuated tokens) or domain words repeated 2+ times
    if (entry.looksTech || entry.count >= 2) {
      foundMap.set(stemKey, {
        term: entry.display,
        key: stemKey,
        count: entry.count,
        weight: entry.looksTech ? 1.5 : 1,
        isTech: entry.looksTech,
        matchForms: [entry.display, stemKey],
      });
    }
  }

  // Fallback: if JD is valid (>= 20 chars) and had very few curated/repeated terms, include meaningful unigrams
  if (foundMap.size < 4) {
    for (const [stemKey, entry] of freqMap.entries()) {
      if (foundMap.has(stemKey)) continue;
      if (entry.display.length >= 4) {
        foundMap.set(stemKey, {
          term: entry.display,
          key: stemKey,
          count: entry.count,
          weight: 1,
          isTech: false,
          matchForms: [entry.display, stemKey],
        });
      }
      if (foundMap.size >= 12) break;
    }
  }

  return Array.from(foundMap.values())
    .sort((a, b) => {
      const scoreA = a.weight * 10 + a.count;
      const scoreB = b.weight * 10 + b.count;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return a.term.localeCompare(b.term);
    })
    .slice(0, 36);
}

function isKeywordPresentInResume(
  keyword: ExtractedKeyword,
  resumeText: string,
  resumeWordSet: Set<string>,
  normalizedResume: string
): boolean {
  if (keyword.key === "c") {
    return (
      extractStandaloneCLang(resumeText) > 0 ||
      countPatternMatches(resumeText, createBoundaryPattern("Embedded C")) > 0
    );
  }

  for (const form of keyword.matchForms) {
    if (countPatternMatches(resumeText, createBoundaryPattern(form)) > 0) {
      return true;
    }

    const lowerForm = form.toLowerCase();
    const stemForm = normalizeStem(lowerForm);

    if (resumeWordSet.has(lowerForm) || resumeWordSet.has(stemForm)) {
      return true;
    }

    if (lowerForm.includes(" ") || lowerForm.includes("-")) {
      const normalizedForm = normalizeForPhraseSearch(form);
      if (
        normalizedForm.length >= 3 &&
        normalizedResume.includes(normalizedForm)
      ) {
        return true;
      }
      const stemmedPhrase = normalizeStem(normalizedForm);
      if (
        stemmedPhrase.length >= 3 &&
        normalizedResume.includes(stemmedPhrase)
      ) {
        return true;
      }
    }
  }

  return false;
}

function analyzeResumeStructure(
  resumeText: string,
  selectableTextSource: "pdf" | "file" | "pasted"
): AtsStructureAnalysis {
  const trimmed = resumeText.trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const wordCountStatus: AtsStructureAnalysis["wordCountStatus"] =
    wordCount < 300 ? "short" : wordCount > 800 ? "long" : "ideal";

  const hasEmail = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(resumeText);
  const hasPhone =
    /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4}/.test(
      resumeText
    );
  const hasProfileLink =
    /(?:linkedin\.com|github\.com|gitlab\.com|portfolio|https?:\/\/)/i.test(
      resumeText
    );

  const sections: SectionCheck[] = [
    {
      label: "Education",
      found: /(?:^|\n)\s*(?:education|academic\s+background|academics|qualifications)\b/i.test(
        resumeText
      ),
    },
    {
      label: "Experience",
      found: /(?:^|\n)\s*(?:experience|work\s+experience|internships?|employment|professional\s+experience)\b/i.test(
        resumeText
      ),
    },
    {
      label: "Projects",
      found: /(?:^|\n)\s*(?:projects?|academic\s+projects?|personal\s+projects?|key\s+projects?)\b/i.test(
        resumeText
      ),
    },
    {
      label: "Skills",
      found: /(?:^|\n)\s*(?:skills|technical\s+skills|core\s+competencies|technologies)\b/i.test(
        resumeText
      ),
    },
  ];
  const sectionsFoundCount = sections.filter((s) => s.found).length;

  const quantifiedRaw =
    resumeText.match(
      /(?:\$|₹|€|£)?\b\d+(?:\.\d+)?(?:%|x|X|\+|k|K|M|ms|s\b|GB|MB)\b/g
    ) ?? [];
  const quantifiedMatches = Array.from(new Set(quantifiedRaw));

  const nonWhitespace = trimmed.replace(/\s+/g, "");
  const alphaNumCount = (nonWhitespace.match(/[A-Za-z0-9]/g) ?? []).length;
  const alphaNumRatio =
    nonWhitespace.length > 0 ? alphaNumCount / nonWhitespace.length : 0;
  const hasGarbledChars = /\uFFFD/.test(trimmed);
  const hasSelectableText =
    trimmed.length >= 40 && alphaNumRatio >= 0.55 && !hasGarbledChars;

  const strongVerbsFound = STRONG_ACTION_VERBS.filter((verb) =>
    new RegExp(`\\b${verb}\\b`, "i").test(resumeText)
  );
  const weakPhrasesFound = WEAK_PHRASES.filter((phrase) =>
    new RegExp(`\\b${escapeRegex(phrase)}\\b`, "i").test(resumeText)
  );

  // Standalone ATS Formatting & Resume Structure Score (0–100)
  const contactScore =
    (hasEmail ? 8 : 0) + (hasPhone ? 6 : 0) + (hasProfileLink ? 6 : 0);

  const sectionsScore =
    (sections[0].found ? 7 : 0) +
    (sections[1].found ? 6 : 0) +
    (sections[2].found ? 6 : 0) +
    (sections[3].found ? 6 : 0);

  const quantifiedScore =
    quantifiedMatches.length >= 4
      ? 20
      : quantifiedMatches.length === 3
        ? 16
        : quantifiedMatches.length === 2
          ? 12
          : quantifiedMatches.length === 1
            ? 8
            : 0;

  const lengthScore =
    wordCount >= 300 && wordCount <= 800
      ? 15
      : (wordCount >= 200 && wordCount < 300) ||
          (wordCount > 800 && wordCount <= 1000)
        ? 11
        : (wordCount >= 100 && wordCount < 200) ||
            (wordCount > 1000 && wordCount <= 1300)
          ? 7
          : 3;

  const selectableTextScore = hasSelectableText ? 10 : 3;

  const verbScore =
    (strongVerbsFound.length >= 4
      ? 8
      : strongVerbsFound.length >= 2
        ? 5
        : strongVerbsFound.length >= 1
          ? 3
          : 0) + (weakPhrasesFound.length === 0 ? 2 : 0);

  const structureScore = Math.max(
    0,
    Math.min(
      100,
      contactScore +
        sectionsScore +
        quantifiedScore +
        lengthScore +
        selectableTextScore +
        verbScore
    )
  );

  return {
    structureScore,
    wordCount,
    wordCountStatus,
    hasEmail,
    hasPhone,
    hasProfileLink,
    sections,
    sectionsFoundCount,
    quantifiedMatches,
    hasSelectableText,
    selectableTextSource,
    strongVerbsFound,
    weakPhrasesFound,
  };
}

function analyzeResumeAndJd(
  resumeText: string,
  jdText: string,
  selectableTextSource: "pdf" | "file" | "pasted"
): AtsAnalysis {
  const structure = analyzeResumeStructure(resumeText, selectableTextSource);
  const trimmedJd = jdText.trim();

  if (trimmedJd.length < MIN_JD_CHARS) {
    return {
      jdStatus: "missing",
      jobRelevanceScore: null,
      matched: [],
      missing: [],
      totalJdKeywords: 0,
      structure,
    };
  }

  const jdKeywords = extractJdKeywords(trimmedJd);
  if (jdKeywords.length === 0) {
    return {
      jdStatus: "no-keywords",
      jobRelevanceScore: null,
      matched: [],
      missing: [],
      totalJdKeywords: 0,
      structure,
    };
  }

  const resumeWordSet = buildNormalizedWordSet(resumeText);
  const normalizedResume = normalizeForPhraseSearch(resumeText);

  const matched: ExtractedKeyword[] = [];
  const missing: ExtractedKeyword[] = [];
  let matchedWeight = 0;
  let totalWeight = 0;

  for (const kw of jdKeywords) {
    totalWeight += kw.weight;
    if (isKeywordPresentInResume(kw, resumeText, resumeWordSet, normalizedResume)) {
      matched.push(kw);
      matchedWeight += kw.weight;
    } else {
      missing.push(kw);
    }
  }

  const jobRelevanceScore =
    totalWeight > 0 ? Math.round((matchedWeight / totalWeight) * 100) : null;

  return {
    jdStatus: jobRelevanceScore === null ? "no-keywords" : "scored",
    jobRelevanceScore,
    matched,
    missing,
    totalJdKeywords: jdKeywords.length,
    structure,
  };
}

async function extractTextFromPdfFile(file: File): Promise<string> {
  const pdfjsLib = await import("pdfjs-dist");
  pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
  });

  try {
    const pdfDoc = await loadingTask.promise;
    const pageTexts: string[] = [];
    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const content = await page.getTextContent();
      const lines: string[] = [];
      let currentLine = "";
      let lastY: number | null = null;

      for (const item of content.items) {
        if ("str" in item && typeof item.str === "string") {
          const y =
            "transform" in item && Array.isArray(item.transform)
              ? Number(item.transform[5])
              : null;
          if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
            if (currentLine.trim()) lines.push(currentLine.trim());
            currentLine = item.str;
          } else {
            currentLine += (currentLine && !currentLine.endsWith(" ") ? " " : "") + item.str;
          }
          if (y !== null) lastY = y;
        }
      }
      if (currentLine.trim()) lines.push(currentLine.trim());
      pageTexts.push(lines.join("\n"));
    }
    return pageTexts.join("\n\n").replace(/[ \t]+/g, " ").trim();
  } finally {
    await loadingTask.destroy();
  }
}

function ScoreRing({
  score,
  label,
  emptyDisplay = "—",
}: {
  score: number | null;
  label: string;
  emptyDisplay?: string;
}) {
  const radius = 48;
  const stroke = 8;
  const normalizedRadius = radius - stroke / 2;
  const circumference = normalizedRadius * 2 * Math.PI;
  const numericScore = score === null ? 0 : Math.max(0, Math.min(100, score));
  const offset = circumference - (numericScore / 100) * circumference;

  const strokeClass =
    score === null
      ? "stroke-zinc-300 dark:stroke-zinc-700"
      : score >= 75
        ? "stroke-emerald-500 dark:stroke-emerald-400"
        : score >= 50
          ? "stroke-amber-500 dark:stroke-amber-400"
          : "stroke-red-500 dark:stroke-red-400";

  const textClass =
    score === null
      ? "text-zinc-500 dark:text-zinc-400"
      : score >= 75
        ? "text-emerald-600 dark:text-emerald-400"
        : score >= 50
          ? "text-amber-600 dark:text-amber-400"
          : "text-red-600 dark:text-red-400";

  return (
    <div className="relative flex h-22 w-22 shrink-0 items-center justify-center sm:h-28 sm:w-28">
      <svg
        viewBox={`0 0 ${radius * 2} ${radius * 2}`}
        className="h-full w-full -rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={radius}
          cy={radius}
          r={normalizedRadius}
          fill="transparent"
          strokeWidth={stroke}
          className="stroke-zinc-200 dark:stroke-zinc-800"
        />
        <circle
          cx={radius}
          cy={radius}
          r={normalizedRadius}
          fill="transparent"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          style={{ strokeDashoffset: offset }}
          className={cn(
            "transition-[stroke-dashoffset] duration-300",
            strokeClass
          )}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span
          className={cn(
            "font-mono text-lg font-bold tracking-tight tabular-nums sm:text-2xl",
            textClass
          )}
        >
          {score === null ? emptyDisplay : `${score}%`}
        </span>
        <span className="max-w-[66px] text-[9px] leading-tight font-medium text-zinc-500 sm:max-w-[74px] sm:text-[10px] dark:text-zinc-400">
          {label}
        </span>
      </div>
    </div>
  );
}

export default function AtsResumeMatcherTool() {
  const { stagedText, consumeStagedData } = useFileHandoff();

  const [resumeText, setResumeText] = useState(() => stagedText ?? "");
  const [jdText, setJdText] = useState("");
  const [selectedPresetId, setSelectedPresetId] = useState("");
  const [loadedPdfName, setLoadedPdfName] = useState<string | null>(null);
  const [textSource, setTextSource] = useState<"pdf" | "file" | "pasted">(
    "pasted"
  );
  const [isExtractingPdf, setIsExtractingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copiedMissing, setCopiedMissing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleResumeFile = useCallback(async (file: File) => {
    setPdfError(null);
    const isPdf =
      file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (isPdf) {
      setIsExtractingPdf(true);
      try {
        const extracted = await extractTextFromPdfFile(file);
        if (!extracted) {
          setPdfError(
            "This PDF appears to be a scanned image with no selectable text layer. Paste your resume text manually or export as a text-based PDF."
          );
        } else {
          setResumeText(extracted);
          setLoadedPdfName(file.name);
          setTextSource("pdf");
        }
      } catch {
        setPdfError(
          "Could not read this PDF locally. Ensure it is not password-protected or corrupted."
        );
      } finally {
        setIsExtractingPdf(false);
      }
      return;
    }

    try {
      const plain = await file.text();
      setResumeText(plain);
      setLoadedPdfName(file.name);
      setTextSource("file");
    } catch {
      setPdfError("Could not read text from this file.");
    }
  }, []);

  useEffect(() => {
    const staged = consumeStagedData();
    if (staged.text) return;
    const candidate = staged.files.find(
      (file) =>
        file.type === "application/pdf" ||
        file.type === "text/plain" ||
        /\.(pdf|txt)$/i.test(file.name)
    );
    if (!candidate) return;

    let cancelled = false;
    const isPdf =
      candidate.type === "application/pdf" || /\.pdf$/i.test(candidate.name);

    const task = isPdf
      ? extractTextFromPdfFile(candidate)
      : candidate.text();

    void task
      .then((extracted) => {
        if (!cancelled && extracted) {
          setResumeText(extracted);
          setLoadedPdfName(candidate.name);
          setTextSource(isPdf ? "pdf" : "file");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPdfError(
            "Could not automatically extract text from the staged file."
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [consumeStagedData]);

  const handleApplyPreset = useCallback((presetId: string) => {
    setSelectedPresetId(presetId);
    const preset = ROLE_PRESETS.find((item) => item.id === presetId);
    if (preset) {
      setJdText(preset.jd);
    }
  }, []);

  const analysis = useMemo(() => {
    if (!resumeText.trim()) return null;
    return analyzeResumeAndJd(resumeText, jdText, textSource);
  }, [resumeText, jdText, textSource]);

  const handleCopyMissing = async () => {
    if (!analysis || analysis.missing.length === 0) return;
    try {
      await navigator.clipboard.writeText(
        analysis.missing.map((item) => item.term).join(", ")
      );
      setCopiedMissing(true);
      window.setTimeout(() => setCopiedMissing(false), 1800);
    } catch {
      // Ignore clipboard permission failure
    }
  };

  return (
    <div className="space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf,text/plain,.txt"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            void handleResumeFile(file);
          }
          event.target.value = "";
        }}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="ats-resume-input"
              className="text-sm font-semibold text-zinc-950 dark:text-zinc-50"
            >
              1. Your Resume (PDF or Text)
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 sm:min-h-[34px] dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload PDF
              </button>
              <button
                type="button"
                onClick={() => {
                  setResumeText(SAMPLE_RESUME);
                  setLoadedPdfName(null);
                  setTextSource("pasted");
                  setPdfError(null);
                }}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 sm:min-h-[34px] dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <FileText className="h-3.5 w-3.5" />
                Sample
              </button>
              {resumeText ? (
                <button
                  type="button"
                  onClick={() => {
                    setResumeText("");
                    setLoadedPdfName(null);
                    setTextSource("pasted");
                    setPdfError(null);
                  }}
                  aria-label="Clear resume"
                  className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 sm:min-h-[34px] sm:min-w-[34px] dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </div>

          <div
            onDragOver={(event) => {
              event.preventDefault();
              if (!isDragging) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setIsDragging(false);
              const file = event.dataTransfer.files?.[0];
              if (file) {
                void handleResumeFile(file);
              }
            }}
            className={cn(
              "relative rounded-xl border transition-colors",
              isDragging
                ? "border-emerald-500 bg-emerald-50/40 dark:border-emerald-400 dark:bg-emerald-950/20"
                : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950"
            )}
          >
            {loadedPdfName ? (
              <div className="flex items-center justify-between border-b border-zinc-100 bg-emerald-50/60 px-3 py-1.5 text-[11px] font-medium text-emerald-800 dark:border-zinc-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                <span className="flex items-center gap-1.5 truncate">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  Extracted locally from {loadedPdfName}
                </span>
              </div>
            ) : null}

            <textarea
              id="ats-resume-input"
              rows={10}
              value={resumeText}
              onChange={(event) => {
                setResumeText(event.target.value);
                if (loadedPdfName) {
                  setLoadedPdfName(null);
                  setTextSource("pasted");
                }
              }}
              placeholder="Tap Upload PDF or paste your resume text directly…"
              className="block w-full resize-y rounded-xl bg-transparent p-3.5 text-base leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:outline-none sm:text-sm dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />

            {isExtractingPdf ? (
              <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-white/85 backdrop-blur-[1px] dark:bg-zinc-950/85">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Extracting PDF text locally…
                </span>
              </div>
            ) : null}
          </div>

          {pdfError ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
              {pdfError}
            </p>
          ) : null}
        </div>

        <div className="min-w-0 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="ats-jd-input"
              className="text-sm font-semibold text-zinc-950 dark:text-zinc-50"
            >
              2. Target Job / Internship Description
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="relative inline-flex items-center">
                <Briefcase
                  aria-hidden="true"
                  className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400"
                />
                <select
                  aria-label="Role preset job description"
                  value={selectedPresetId}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value) {
                      handleApplyPreset(value);
                    } else {
                      setSelectedPresetId("");
                    }
                  }}
                  className="min-h-[42px] rounded-lg border border-zinc-200 bg-white py-1.5 pr-3 pl-8 text-base font-medium text-zinc-700 transition-colors hover:bg-zinc-50 focus:border-zinc-400 focus:outline-none sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  <option value="">Role Preset…</option>
                  {ROLE_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </div>
              {jdText ? (
                <button
                  type="button"
                  onClick={() => {
                    setJdText("");
                    setSelectedPresetId("");
                  }}
                  aria-label="Clear job description"
                  className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 sm:min-h-[38px] sm:min-w-[38px] dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
            <textarea
              id="ats-jd-input"
              rows={10}
              value={jdText}
              onChange={(event) => {
                setJdText(event.target.value);
                setSelectedPresetId("");
              }}
              placeholder="Paste a Job Description or pick a role preset above to score keyword alignment…"
              className="block w-full resize-y rounded-xl bg-transparent p-3.5 text-base leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:outline-none sm:text-sm dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
          </div>
        </div>
      </div>

      {!analysis ? (
        <div className="rounded-2xl border border-dashed border-zinc-200 bg-zinc-50/50 px-6 py-10 text-center dark:border-zinc-800 dark:bg-zinc-950/40">
          <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            Upload a Resume PDF or paste your resume text to start local ATS
            analysis
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            We immediately check ATS formatting &amp; structure, and score job
            relevance as soon as you paste a JD or pick a role preset.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Dual Score Summary: Compact 2-column grid on phones, spacious side-by-side on desktop */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            {/* Job Relevance Card */}
            <div className="flex min-w-0 flex-col items-center gap-3 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-3 sm:flex-row sm:gap-5 sm:p-5 dark:border-zinc-800 dark:bg-zinc-950/60">
              <ScoreRing
                score={analysis.jobRelevanceScore}
                label={
                  analysis.jdStatus === "missing"
                    ? "No JD"
                    : analysis.jdStatus === "no-keywords"
                      ? "No Skills"
                      : "Job Relevance"
                }
                emptyDisplay="—"
              />

              <div className="min-w-0 flex-1 space-y-1.5 text-center sm:space-y-2 sm:text-left">
                {analysis.jdStatus === "missing" ? (
                  <>
                    <div className="flex flex-wrap items-center justify-center gap-1.5 sm:justify-start sm:gap-2">
                      <h2 className="text-xs font-semibold text-zinc-950 sm:text-sm dark:text-zinc-50">
                        Job Relevance
                      </h2>
                      <span className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-2 py-0.5 text-[10px] font-medium text-zinc-600 sm:text-[11px] dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                        <Info className="h-3 w-3 shrink-0" />
                        Awaiting JD
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-zinc-600 sm:text-xs dark:text-zinc-400">
                      Paste a JD or pick a role preset to score relevance.
                    </p>
                    <div className="hidden flex-wrap justify-center gap-1.5 pt-1 sm:flex sm:justify-start">
                      {ROLE_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleApplyPreset(preset.id)}
                          className="rounded-lg border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </>
                ) : analysis.jdStatus === "no-keywords" ? (
                  <>
                    <div className="flex flex-wrap items-center justify-center gap-1.5 sm:justify-start sm:gap-2">
                      <h2 className="text-xs font-semibold text-zinc-950 sm:text-sm dark:text-zinc-50">
                        Job Relevance
                      </h2>
                      <span className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-2 py-0.5 text-[10px] font-medium text-zinc-600 sm:text-[11px] dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                        <Info className="h-3 w-3 shrink-0" />
                        No skills
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-zinc-600 sm:text-xs dark:text-zinc-400">
                      Add concrete skills, tools, or frameworks to the JD to score relevance.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-center gap-1.5 sm:justify-start sm:gap-2">
                      <h2 className="text-xs font-semibold text-zinc-950 sm:text-sm dark:text-zinc-50">
                        {(analysis.jobRelevanceScore ?? 0) >= 75
                          ? "Strong Match"
                          : (analysis.jobRelevanceScore ?? 0) >= 50
                            ? "Moderate Match"
                            : "Low Alignment"}
                      </h2>
                      <span className="rounded-full bg-zinc-200/80 px-2 py-0.5 font-mono text-[10px] font-semibold text-zinc-700 tabular-nums sm:px-2.5 sm:text-[11px] dark:bg-zinc-800 dark:text-zinc-300">
                        {analysis.matched.length}/{analysis.totalJdKeywords}{" "}
                        <span className="hidden sm:inline">keywords</span>
                      </span>
                    </div>
                    <p className="hidden text-xs leading-relaxed text-zinc-600 sm:block dark:text-zinc-400">
                      {analysis.missing.length === 0
                        ? "Every meaningful skill and domain keyword from the JD appears in your resume."
                        : `Weighted toward technical skills. Cover missing terms like ${analysis.missing
                            .slice(0, 3)
                            .map((k) => k.term)
                            .join(", ")} in authentic project or skill entries to lift relevance.`}
                    </p>
                  </>
                )}
              </div>
            </div>

            {/* Standalone ATS Formatting & Resume Structure Score Card */}
            <div className="flex min-w-0 flex-col items-center gap-3 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-3 sm:flex-row sm:gap-5 sm:p-5 dark:border-zinc-800 dark:bg-zinc-950/60">
              <ScoreRing
                score={analysis.structure.structureScore}
                label="ATS Structure"
              />

              <div className="min-w-0 flex-1 space-y-1.5 text-center sm:space-y-2 sm:text-left">
                <div className="flex flex-wrap items-center justify-center gap-1.5 sm:justify-start sm:gap-2">
                  <h2 className="text-xs font-semibold text-zinc-950 sm:text-sm dark:text-zinc-50">
                    ATS Structure
                  </h2>
                  <span className="rounded-full bg-zinc-200/80 px-2 py-0.5 font-mono text-[10px] font-semibold text-zinc-700 tabular-nums sm:px-2.5 sm:text-[11px] dark:bg-zinc-800 dark:text-zinc-300">
                    {analysis.structure.sectionsFoundCount}/4
                    <span className="hidden sm:inline"> · Standalone</span>
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-zinc-600 sm:hidden dark:text-zinc-400">
                  <span className="font-mono tabular-nums">{analysis.structure.wordCount}</span> words ·{" "}
                  <span className="font-mono tabular-nums">{analysis.structure.quantifiedMatches.length}</span> metrics
                </p>
                <p className="hidden text-xs leading-relaxed text-zinc-600 sm:block dark:text-zinc-400">
                  Evaluated directly from your resume across contact details,
                  standard sections (<span className="font-mono tabular-nums">{analysis.structure.sectionsFoundCount}/4</span>),
                  quantified impact (<span className="font-mono tabular-nums">{analysis.structure.quantifiedMatches.length}</span>{" "}
                  metrics), length (<span className="font-mono tabular-nums">{analysis.structure.wordCount}</span> words), and
                  selectable text quality.
                </p>
              </div>
            </div>
          </div>

          {/* Mobile quick role presets when awaiting JD */}
          {analysis.jdStatus === "missing" ? (
            <div className="flex flex-wrap gap-1.5 sm:hidden">
              {ROLE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyPreset(preset.id)}
                  className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          ) : null}

          {/* Transparent Matched & Missing Keywords */}
          {analysis.jdStatus === "scored" ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="min-w-0 space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/40">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      Matched Keywords (<span className="font-mono tabular-nums">{analysis.matched.length}</span>)
                    </span>
                  </h3>
                </div>
                {analysis.matched.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {analysis.matched.map((item) => (
                      <span
                        key={item.key}
                        className="inline-flex max-w-full items-center gap-1 rounded-full border border-emerald-200/90 bg-emerald-50/90 px-2.5 py-1 text-xs font-medium break-words text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/60 dark:text-emerald-300"
                      >
                        <span className="break-words">{item.term}</span>
                        {item.count > 1 ? (
                          <span className="shrink-0 font-mono text-[10px] opacity-75 tabular-nums">
                            ×{item.count}
                          </span>
                        ) : null}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    No extracted JD keywords matched your resume yet.
                  </p>
                )}
              </div>

              <div className="min-w-0 space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/40">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500 dark:text-amber-400" />
                    <span>
                      Missing Keywords (<span className="font-mono tabular-nums">{analysis.missing.length}</span>)
                    </span>
                  </h3>
                  {analysis.missing.length > 0 ? (
                    <button
                      type="button"
                      onClick={handleCopyMissing}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
                    >
                      {copiedMissing ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          Copy list
                        </>
                      )}
                    </button>
                  ) : null}
                </div>

                {analysis.missing.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {analysis.missing.map((item) => (
                      <span
                        key={item.key}
                        className={cn(
                          "inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium break-words",
                          item.isTech && item.count >= 2
                            ? "border-red-200/90 bg-red-50/90 text-red-800 dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-300"
                            : "border-amber-200/90 bg-amber-50/90 text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/60 dark:text-amber-300"
                        )}
                      >
                        <span className="break-words">{item.term}</span>
                        {item.count > 1 ? (
                          <span className="shrink-0 font-mono text-[10px] opacity-80 tabular-nums">
                            ×{item.count}
                          </span>
                        ) : null}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    No extracted keywords missing!
                  </p>
                )}
              </div>
            </div>
          ) : null}

          {/* Standalone ATS Formatting & Resume Structure Breakdown */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              ATS Formatting &amp; Resume Structure Checks
            </h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Contact Info
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums",
                      analysis.structure.hasEmail &&
                        analysis.structure.hasPhone &&
                        analysis.structure.hasProfileLink
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                        : "bg-amber-50 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                    )}
                  >
                    {[
                      analysis.structure.hasEmail,
                      analysis.structure.hasPhone,
                      analysis.structure.hasProfileLink,
                    ].filter(Boolean).length}
                    /3 found
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                  {[
                    { label: "Email", ok: analysis.structure.hasEmail },
                    { label: "Phone", ok: analysis.structure.hasPhone },
                    {
                      label: "GitHub/LinkedIn",
                      ok: analysis.structure.hasProfileLink,
                    },
                  ].map((item) => (
                    <span
                      key={item.label}
                      className={cn(
                        "rounded-md px-1.5 py-0.5 font-medium",
                        item.ok
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : "bg-zinc-100 text-zinc-500 line-through dark:bg-zinc-800 dark:text-zinc-500"
                      )}
                    >
                      {item.label}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Standard Sections
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums",
                      analysis.structure.sectionsFoundCount >= 3
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                        : "bg-amber-50 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                    )}
                  >
                    {analysis.structure.sectionsFoundCount}/4 found
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                  {analysis.structure.sections.map((section) => (
                    <span
                      key={section.label}
                      className={cn(
                        "rounded-md px-1.5 py-0.5 font-medium",
                        section.found
                          ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : "bg-zinc-100 text-zinc-500 line-through dark:bg-zinc-800 dark:text-zinc-500"
                      )}
                    >
                      {section.label}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Quantified Impact
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums",
                      analysis.structure.quantifiedMatches.length >= 3
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                        : "bg-amber-50 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                    )}
                  >
                    {analysis.structure.quantifiedMatches.length} metrics
                  </span>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  {analysis.structure.quantifiedMatches.length > 0
                    ? `Found: ${analysis.structure.quantifiedMatches.slice(0, 6).join(", ")}.`
                    : "No percentages or multipliers (e.g. 25%, 3x, 500+) found yet. Quantify outcomes!"}
                </p>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Resume Length
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums",
                      analysis.structure.wordCountStatus === "ideal"
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                        : "bg-amber-50 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                    )}
                  >
                    {analysis.structure.wordCount} words
                  </span>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  {analysis.structure.wordCountStatus === "ideal"
                    ? "Right inside the sweet spot (300–800 words) for a sharp 1-page resume."
                    : analysis.structure.wordCountStatus === "short"
                      ? "Under 300 words. Expand project impact bullets and technical stack details."
                      : "Over 800 words. Tighten older bullets to keep a scannable 1-page student resume."}
                </p>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Selectable Text
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                      analysis.structure.hasSelectableText
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                        : "bg-amber-50 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                    )}
                  >
                    {analysis.structure.hasSelectableText
                      ? "ATS Readable"
                      : "Check Format"}
                  </span>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  {analysis.structure.hasSelectableText
                    ? analysis.structure.selectableTextSource === "pdf"
                      ? "Clean selectable PDF text layer verified locally — no image-only scan issues."
                      : "Clean plain text detected with healthy character encoding for ATS parsers."
                    : "Text is very short or contains unusual symbols. Export directly from LaTeX/Docs as a text PDF."}
                </p>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Action Verbs
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums",
                      analysis.structure.strongVerbsFound.length >= 4 &&
                        analysis.structure.weakPhrasesFound.length === 0
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                        : "bg-amber-50 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300"
                    )}
                  >
                    {analysis.structure.strongVerbsFound.length} strong
                  </span>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  {analysis.structure.weakPhrasesFound.length > 0
                    ? `Replace weak phrases: "${analysis.structure.weakPhrasesFound.join('", "')}".`
                    : analysis.structure.strongVerbsFound.length > 0
                      ? `Strong verbs: ${analysis.structure.strongVerbsFound.slice(0, 5).join(", ")}.`
                      : "Start bullets with strong verbs like Engineered, Built, Optimized, or Automated."}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
