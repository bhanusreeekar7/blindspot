import type { TopicPack } from "@/types/blindspot";

export const PRESET_PACKS: TopicPack[] = [
  {
    id: "caching",
    title: "How Caching Works",
    domain: "System Design",
    difficulty: "Core",
    tagline: "Explain cache-aside reads, then survive a live stale-data production outage.",
    promptHint:
      "Start by explaining what happens when a client requests a product price from the App Server.",
    sourceType: "preset",
    nodes: [
      {
        id: "client",
        label: "Client Browser",
        sublabel: "GET /product/42",
        category: "client",
        position: { x: 40, y: 165 },
        starter: true,
        keywords: ["client", "browser", "user", "request", "frontend"],
      },
      {
        id: "app",
        label: "App Server",
        sublabel: "Node / API Tier",
        category: "compute",
        position: { x: 280, y: 165 },
        starter: true,
        keywords: ["app", "server", "api", "backend", "handler"],
      },
      {
        id: "redis",
        label: "Redis Cache",
        sublabel: "In-Memory KV · <2ms",
        category: "cache",
        position: { x: 540, y: 55 },
        keywords: ["redis", "cache", "memory", "hit", "miss", "fast", "ram"],
      },
      {
        id: "db",
        label: "Primary Postgres",
        sublabel: "Source of Truth · 45ms",
        category: "database",
        position: { x: 540, y: 275 },
        keywords: ["db", "database", "postgres", "sql", "disk", "miss", "fallback", "populate"],
      },
      {
        id: "invalidation",
        label: "Invalidation Guard",
        sublabel: "TTL + Write-Through",
        category: "security",
        position: { x: 800, y: 165 },
        keywords: ["ttl", "expire", "invalidate", "evict", "write-through", "delete", "purge", "sync"],
      },
    ],
    edges: [
      { id: "e-client-app", source: "client", target: "app", label: "HTTP GET", starter: true },
      { id: "e-app-redis", source: "app", target: "redis", label: "1. Cache Lookup" },
      { id: "e-app-db", source: "app", target: "db", label: "2. On Miss → Query DB" },
      { id: "e-db-redis", source: "db", target: "redis", label: "3. Populate Cache" },
      { id: "e-db-inv", source: "db", target: "invalidation", label: "On Write → Event" },
      { id: "e-inv-redis", source: "invalidation", target: "redis", label: "DEL / Update Key" },
    ],
    faults: [
      {
        id: "stale_price",
        nodeId: "redis",
        code: "STALE_DATA",
        title: "Stale Cache Leak",
        bannerText: "DB price updated to ₹899 → Redis still serves ₹499!",
        leakingEdgeId: "e-app-redis",
        coachChallengeHinglish:
          "Read path bilkul sahi hai! Par ek blind spot hai — admin ne DB mein price ₹499 se ₹899 kar diya, aur screen pe dekho: Redis abhi bhi purana ₹499 de raha hai! Isko kaise fix karoge?",
        coachChallengeEnglish:
          "Your read path is solid — but look at the red fault on screen! The DB price changed from ₹499 to ₹899, yet Redis is still serving ₹499. How do you stop stale reads?",
        validFixKeywords: [
          "ttl",
          "expir",
          "invalidat",
          "write-through",
          "write through",
          "delete",
          "evict",
          "purge",
          "pub/sub",
          "cdc",
          "update cache",
          "cache bust",
        ],
        weakFixKeywords: ["restart", "refresh", "bigger", "faster", "more ram", "sync automatically"],
        weakFixPushback:
          "Redis khud se DB changes nahi jaanta aur server restart karne se downtime aayega. Write path pe exact mechanism kya lagaaoge — TTL, delete-on-write, ya write-through?",
        resolvedLabel: "TTL + Write Invalidation Active",
        rubricId: "invalidation",
      },
    ],
    rubric: [
      {
        id: "read_path",
        label: "Cache-Aside Hit Path",
        shortLabel: "Read Path",
        prismInstruction:
          "Did the learner explain that the app server checks the cache (Redis) first and returns immediately on a cache hit?",
        keywords: ["redis", "cache", "hit", "check", "first", "pehle"],
      },
      {
        id: "miss_fallback",
        label: "Miss Fallback & Populate",
        shortLabel: "Miss Fallback",
        prismInstruction:
          "Did the learner explain that on a cache miss, the server queries the primary database and stores the result back in the cache?",
        keywords: ["miss", "db", "database", "postgres", "store", "rakh", "populate", "laake"],
      },
      {
        id: "invalidation",
        label: "Stale Data & Invalidation",
        shortLabel: "Invalidation",
        prismInstruction:
          "Did the learner propose a concrete cache invalidation strategy such as TTL expiration, cache deletion on write, or write-through updates?",
        keywords: ["ttl", "expir", "invalidat", "write-through", "delete", "evict", "purge"],
      },
      {
        id: "tradeoffs",
        label: "Consistency vs Latency",
        shortLabel: "Trade-offs",
        prismInstruction:
          "Did the learner acknowledge latency benefits, memory limits, or eventual consistency trade-offs of caching?",
        keywords: ["fast", "latency", "consistent", "stale", "memory", "lru", "stampede", "load"],
      },
    ],
    demoSteps: [
      {
        label: "1. Explain Read Path (Hinglish)",
        language: "hi-IN",
        utterance:
          "Pehle client request App Server pe jaati hai, woh Redis cache check karti hai. Cache hit hua toh turant return, miss hua toh Primary Database se data laake Redis mein store kar deti hai.",
      },
      {
        label: "2. Hand-Wave Fix (Triggers Pushback)",
        language: "hi-IN",
        utterance: "Bas cache automatically sync ho jayega ya server refresh kar denge.",
      },
      {
        label: "3. Fix BlindSpot (TTL + Invalidation)",
        language: "hi-IN",
        utterance:
          "Jab bhi DB update ho toh write-through ya delete-on-write invalidation chalao, aur safety net ke liye short TTL expire time lagao taaki eventual consistency bounded rahe.",
      },
    ],
  },
  {
    id: "jwt-auth",
    title: "JWT Authentication",
    domain: "Backend Security",
    difficulty: "Core",
    tagline: "Walk through stateless tokens, then handle a stolen-token revocation emergency.",
    promptHint:
      "Explain how a user logs in and accesses protected API routes using a JWT.",
    sourceType: "preset",
    nodes: [
      {
        id: "browser",
        label: "Client App",
        sublabel: "Authorization: Bearer",
        category: "client",
        position: { x: 40, y: 165 },
        starter: true,
        keywords: ["client", "browser", "login", "credentials", "bearer"],
      },
      {
        id: "auth_service",
        label: "Auth Service",
        sublabel: "Signs HS256 / RS256",
        category: "security",
        position: { x: 290, y: 65 },
        starter: true,
        keywords: ["auth", "sign", "secret", "private key", "issue", "token", "jwt"],
      },
      {
        id: "api_gateway",
        label: "Protected API",
        sublabel: "Stateless Signature Verify",
        category: "compute",
        position: { x: 290, y: 265 },
        keywords: ["verify", "signature", "stateless", "middleware", "protected", "api"],
      },
      {
        id: "token_payload",
        label: "Signed JWT Token",
        sublabel: "Header.Payload.Sig",
        category: "concept",
        position: { x: 560, y: 165 },
        keywords: ["jwt", "payload", "base64", "claims", "signature", "exp", "stateless"],
      },
      {
        id: "refresh_vault",
        label: "Refresh + Deny-List",
        sublabel: "15m Access + Revocation",
        category: "database",
        position: { x: 810, y: 165 },
        keywords: ["refresh", "revoke", "blacklist", "denylist", "short", "15", "rotation", "redis"],
      },
    ],
    edges: [
      { id: "e-b-auth", source: "browser", target: "auth_service", label: "POST /login", starter: true },
      { id: "e-auth-jwt", source: "auth_service", target: "token_payload", label: "Sign & Issue JWT" },
      { id: "e-b-api", source: "browser", target: "api_gateway", label: "Send Bearer Token" },
      { id: "e-jwt-api", source: "token_payload", target: "api_gateway", label: "Verify Signature" },
      { id: "e-api-vault", source: "api_gateway", target: "refresh_vault", label: "Check Revoked / Rotate" },
    ],
    faults: [
      {
        id: "stolen_jwt",
        nodeId: "token_payload",
        code: "TOKEN_STOLEN",
        title: "Unrevocable Stolen Token",
        bannerText: "User logged out, but stolen 7-day JWT STILL accesses /bank/transfer!",
        leakingEdgeId: "e-jwt-api",
        coachChallengeHinglish:
          "Stateless verification mast samjhaya! Par screen pe dekho: user ka 7-day JWT chori ho gaya aur usne Logout daba diya — phir bhi hacker API call kar paa raha hai kyunki signature valid hai! Ab kya karoge?",
        coachChallengeEnglish:
          "Great stateless explanation — but look at the crimson fault! A 7-day JWT was stolen and the user clicked Logout, yet the attacker still passes signature checks. How do you revoke it?",
        validFixKeywords: [
          "short",
          "15",
          "refresh",
          "rotat",
          "blacklist",
          "denylist",
          "deny list",
          "revok",
          "redis",
          "jti",
          "token version",
        ],
        weakFixKeywords: ["delete cookie", "localstorage", "clear browser", "encrypt"],
        weakFixPushback:
          "Browser se token delete karne se hacker ke paas jo copy hai woh invalid nahi hoti! Server side pe short-lived access token + refresh rotation ya Redis deny-list kaise use karoge?",
        resolvedLabel: "Short TTL + Refresh Rotation / Deny-List",
        rubricId: "revocation",
      },
    ],
    rubric: [
      {
        id: "issuance",
        label: "Signing & Issuance",
        shortLabel: "Signing",
        prismInstruction:
          "Did the learner explain that the auth server verifies credentials and signs a JWT using a secret or private key?",
        keywords: ["sign", "secret", "key", "login", "issue", "auth"],
      },
      {
        id: "stateless_verify",
        label: "Stateless Verification",
        shortLabel: "Verify",
        prismInstruction:
          "Did the learner explain that protected routes verify the JWT signature without querying the database on every request?",
        keywords: ["verify", "signature", "stateless", "header", "bearer", "middleware"],
      },
      {
        id: "revocation",
        label: "Revocation & Refresh Strategy",
        shortLabel: "Revocation",
        prismInstruction:
          "Did the learner solve stolen-token revocation using short-lived access tokens with refresh token rotation or a server-side Redis deny-list?",
        keywords: ["short", "refresh", "rotat", "blacklist", "denylist", "redis", "revok", "jti"],
      },
      {
        id: "payload_safety",
        label: "Payload Not Encrypted",
        shortLabel: "Safety",
        prismInstruction:
          "Did the learner show awareness of JWT security constraints like not putting secrets in Base64 payloads or using HttpOnly cookies?",
        keywords: ["httponly", "xss", "base64", "password", "secret", "csrf", "cookie"],
      },
    ],
    demoSteps: [
      {
        label: "1. Explain Stateless JWT (Hinglish)",
        language: "hi-IN",
        utterance:
          "Login pe Auth Service password check karke private key se JWT sign karta hai. Phir client har request mein Bearer token bhejta hai aur Protected API statelessly signature verify kar leti hai.",
      },
      {
        label: "2. Hand-Wave Fix (Logout Only)",
        language: "hi-IN",
        utterance: "Logout pe localStorage se token delete kar denge toh kaam ho jayega.",
      },
      {
        label: "3. Fix BlindSpot (Short TTL + Refresh Rotation)",
        language: "hi-IN",
        utterance:
          "Access token ka expiry 15 minute short rakho, HttpOnly cookie mein refresh token rotation lagao, aur immediate logout ke liye Redis mein token jti deny-list mein daal do.",
      },
    ],
  },
  {
    id: "dns",
    title: "DNS Resolution",
    domain: "Networking",
    difficulty: "Intermediate",
    tagline: "Trace typing a URL into an IP address, then debug a live DNS poisoning / TTL outage.",
    promptHint:
      "Explain what happens step-by-step when you type sarvam.ai into your browser.",
    sourceType: "preset",
    nodes: [
      {
        id: "stub",
        label: "Browser & OS Cache",
        sublabel: "sarvam.ai → ?",
        category: "client",
        position: { x: 40, y: 165 },
        starter: true,
        keywords: ["browser", "os", "local", "cache", "type", "url"],
      },
      {
        id: "recursive",
        label: "Recursive Resolver",
        sublabel: "ISP / 1.1.1.1 / 8.8.8.8",
        category: "network",
        position: { x: 280, y: 165 },
        starter: true,
        keywords: ["recursive", "resolver", "isp", "8.8.8.8", "1.1.1.1", "cloudflare"],
      },
      {
        id: "root_tld",
        label: "Root → .ai TLD",
        sublabel: "Iterative Referrals",
        category: "compute",
        position: { x: 540, y: 60 },
        keywords: ["root", "tld", ".ai", ".com", "referral", "iterative", "hierarchy"],
      },
      {
        id: "authoritative",
        label: "Authoritative NS",
        sublabel: "Returns A / AAAA Record",
        category: "database",
        position: { x: 540, y: 270 },
        keywords: ["authoritative", "nameserver", "a record", "ip", "zone", "final"],
      },
      {
        id: "dnssec_ttl",
        label: "DNSSEC + Low TTL",
        sublabel: "Signed Records · Fast Failover",
        category: "security",
        position: { x: 800, y: 165 },
        keywords: ["dnssec", "ttl", "sign", "cryptographic", "doh", "dot", "failover", "spoof"],
      },
    ],
    edges: [
      { id: "e-stub-rec", source: "stub", target: "recursive", label: "UDP :53 Query", starter: true },
      { id: "e-rec-root", source: "recursive", target: "root_tld", label: "Ask Root & TLD" },
      { id: "e-root-auth", source: "root_tld", target: "authoritative", label: "NS Referral" },
      { id: "e-auth-rec", source: "authoritative", target: "recursive", label: "IP + TTL Answer" },
      { id: "e-auth-sec", source: "authoritative", target: "dnssec_ttl", label: "RRSIG Verify" },
    ],
    faults: [
      {
        id: "dns_spoof_ttl",
        nodeId: "recursive",
        code: "CACHE_POISON",
        title: "Forged UDP Response",
        bannerText: "Attacker injected fake IP over plain UDP — 24h TTL traps all users!",
        leakingEdgeId: "e-stub-rec",
        coachChallengeHinglish:
          "Root, TLD aur Authoritative flow solid hai! Par dekho: plain UDP :53 pe attacker ne forged response bhej ke Recursive Resolver poison kar diya — ab 24 ghante tak users fake IP pe jaa rahe hain! Kaise rokoge?",
        coachChallengeEnglish:
          "Great hierarchy walkthrough! But look at the red alert: an attacker spoofed a plain UDP response into the Recursive Resolver with a 24-hour TTL. How do you verify authenticity and limit blast radius?",
        validFixKeywords: [
          "dnssec",
          "sign",
          "signature",
          "cryptograph",
          "ttl",
          "doh",
          "dot",
          "https",
          "tls",
          "verify",
        ],
        weakFixKeywords: ["https", "ssl certificate", "reboot", "clear browser"],
        weakFixPushback:
          "Browser cache clear karne se ISP resolver clean nahi hota! DNS records ko cryptographically verify karne aur failover fast rakhne ke liye kya protocol use karoge?",
        resolvedLabel: "DNSSEC RRSIG + Bounded TTL",
        rubricId: "security_ttl",
      },
    ],
    rubric: [
      {
        id: "local_recursive",
        label: "Local Cache & Resolver",
        shortLabel: "Resolver",
        prismInstruction:
          "Did the learner explain checking browser/OS cache first and then forwarding misses to a recursive DNS resolver?",
        keywords: ["browser", "cache", "recursive", "resolver", "isp"],
      },
      {
        id: "hierarchy",
        label: "Root → TLD → Authoritative",
        shortLabel: "Hierarchy",
        prismInstruction:
          "Did the learner trace the iterative lookup across Root servers, TLD servers, and the Authoritative nameserver?",
        keywords: ["root", "tld", "authoritative", "nameserver", "ip"],
      },
      {
        id: "security_ttl",
        label: "DNSSEC & TTL Control",
        shortLabel: "DNSSEC / TTL",
        prismInstruction:
          "Did the learner address DNS spoofing or stale failover using DNSSEC cryptographic signatures, DoH/DoT, or bounded TTLs?",
        keywords: ["dnssec", "ttl", "sign", "doh", "dot", "cryptograph"],
      },
      {
        id: "record_types",
        label: "Records & Transport",
        shortLabel: "Records",
        prismInstruction:
          "Did the learner mention concrete DNS concepts like A/AAAA/CNAME records or UDP/TCP transport?",
        keywords: ["a record", "aaaa", "cname", "udp", "53", "ip"],
      },
    ],
    demoSteps: [
      {
        label: "1. Trace DNS Lookup (Hinglish)",
        language: "hi-IN",
        utterance:
          "Browser aur OS cache miss hone par query Recursive Resolver pe jaati hai. Woh Root server, phir .ai TLD, aur finally Authoritative nameserver se A record IP laake cache karta hai.",
      },
      {
        label: "2. Fix DNS Poisoning",
        language: "hi-IN",
        utterance:
          "DNSSEC enable karo taaki cryptographic RRSIG signatures verify ho sakein, client se DoH/DoT use karo, aur fast failover ke liye short TTL rakho.",
      },
    ],
  },
  {
    id: "photosynthesis",
    title: "Photosynthesis",
    domain: "NEET / Biology",
    difficulty: "Core",
    tagline: "Teach light reactions & Calvin cycle aloud, then debug a live dark-phase bottleneck.",
    promptHint:
      "Explain how a plant leaf converts sunlight, water, and CO2 into glucose.",
    sourceType: "preset",
    nodes: [
      {
        id: "chlorophyll",
        label: "Thylakoid Light Trap",
        sublabel: "PSII / PSI · Photolysis",
        category: "biology",
        position: { x: 40, y: 165 },
        starter: true,
        keywords: ["sunlight", "light", "chlorophyll", "thylakoid", "water", "h2o", "oxygen"],
      },
      {
        id: "carriers",
        label: "ATP & NADPH",
        sublabel: "Energy Carriers",
        category: "compute",
        position: { x: 295, y: 65 },
        starter: true,
        keywords: ["atp", "nadph", "energy", "electron", "carrier", "light reaction"],
      },
      {
        id: "stomata",
        label: "Stomata & CO2 Intake",
        sublabel: "Gas Exchange Pore",
        category: "network",
        position: { x: 295, y: 270 },
        keywords: ["stomata", "co2", "carbon dioxide", "air", "pore", "guard cell"],
      },
      {
        id: "calvin",
        label: "Stroma Calvin Cycle",
        sublabel: "RuBisCO Carbon Fixation",
        category: "biology",
        position: { x: 565, y: 165 },
        keywords: ["calvin", "stroma", "rubisco", "dark reaction", "glucose", "sugar", "fixation"],
      },
      {
        id: "c4_cam",
        label: "Photorespiration Fix",
        sublabel: "C4 / Bundle Sheath Separation",
        category: "security",
        position: { x: 815, y: 165 },
        keywords: ["photorespiration", "c4", "pep", "bundle sheath", "cam", "night", "oxygen", "rubisco"],
      },
    ],
    edges: [
      { id: "e-ch-car", source: "chlorophyll", target: "carriers", label: "Light Reaction", starter: true },
      { id: "e-car-cal", source: "carriers", target: "calvin", label: "Powers Reduction" },
      { id: "e-sto-cal", source: "stomata", target: "calvin", label: "Feeds CO2" },
      { id: "e-cal-c4", source: "calvin", target: "c4_cam", label: "Hot Climate Adaptation" },
    ],
    faults: [
      {
        id: "hot_day_rubisco",
        nodeId: "calvin",
        code: "PHOTORESPIRATION",
        title: "RuBisCO Binding O2!",
        bannerText: "42°C heat closed stomata → O2 rises → RuBisCO wastes ATP!",
        leakingEdgeId: "e-sto-cal",
        coachChallengeHinglish:
          "Light reaction aur Calvin cycle mast bataya! Par NEET-level twist dekho: 42°C garmi mein stomata band ho gaye, CO2 gir gaya aur O2 badh gaya — screen pe RuBisCO ab O2 se bind hoke ATP waste kar raha hai! Is process ko kya kehte hain aur C4 plants isse kaise bachte hain?",
        coachChallengeEnglish:
          "Solid breakdown of light reactions and the Calvin cycle! Now look at the fault: in 42°C heat, stomata close so O2 builds up and RuBisCO binds O2 instead of CO2. What is this called, and how do C4/CAM plants avoid it?",
        validFixKeywords: [
          "photorespiration",
          "c4",
          "bundle sheath",
          "pep",
          "cam",
          "night",
          "mesophyll",
          "concentrat",
        ],
        weakFixKeywords: ["more water", "more sunlight", "open stomata"],
        weakFixPushback:
          "42°C mein stomata kholne se plant dehydration se mar jayega! RuBisCO ko O2 se bachane ke liye C4 plants PEP carboxylase aur bundle sheath cells kaise use karte hain?",
        resolvedLabel: "C4 / CAM Spatial-Temporal Separation",
        rubricId: "photorespiration",
      },
    ],
    rubric: [
      {
        id: "light_reaction",
        label: "Thylakoid Light Reaction",
        shortLabel: "Light Rxn",
        prismInstruction:
          "Did the learner explain how sunlight splits water in the thylakoid to produce O2, ATP, and NADPH?",
        keywords: ["sunlight", "thylakoid", "water", "atp", "nadph", "oxygen"],
      },
      {
        id: "calvin_cycle",
        label: "Calvin Cycle & RuBisCO",
        shortLabel: "Calvin Cycle",
        prismInstruction:
          "Did the learner explain that ATP and NADPH drive CO2 fixation in the stroma via RuBisCO to synthesize glucose?",
        keywords: ["calvin", "stroma", "co2", "rubisco", "glucose", "sugar"],
      },
      {
        id: "photorespiration",
        label: "Photorespiration & C4/CAM",
        shortLabel: "C4 / CAM Fix",
        prismInstruction:
          "Did the learner identify photorespiration and explain how C4 (PEP carboxylase / bundle sheath) or CAM plants prevent RuBisCO from binding oxygen?",
        keywords: ["photorespiration", "c4", "pep", "bundle sheath", "cam", "night"],
      },
      {
        id: "energy_coupling",
        label: "Light–Dark Coupling",
        shortLabel: "Coupling",
        prismInstruction:
          "Did the learner connect why the 'dark' Calvin cycle still depends directly on ATP/NADPH produced by the light reaction?",
        keywords: ["depend", "atp", "nadph", "dark", "stroma", "light"],
      },
    ],
    demoSteps: [
      {
        label: "1. Explain Light & Calvin (Hinglish)",
        language: "hi-IN",
        utterance:
          "Thylakoid mein sunlight se water split hota hai aur ATP, NADPH aur oxygen banti hai. Phir stomata se aayi CO2 stroma mein RuBisCO ke through Calvin cycle mein glucose banati hai.",
      },
      {
        label: "2. Fix Photorespiration (C4 Plants)",
        language: "hi-IN",
        utterance:
          "Isko photorespiration kehte hain. C4 plants mesophyll mein PEP carboxylase se CO2 fix karke bundle sheath cells mein concentrate kar dete hain jahan RuBisCO safely kaam karta hai.",
      },
    ],
  },
];

export function getPresetPack(id: string): TopicPack | undefined {
  return PRESET_PACKS.find((p) => p.id === id);
}
