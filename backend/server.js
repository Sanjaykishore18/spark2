const express = require('express');
const cors = require('cors');
const multer = require('multer');
const axios = require('axios');
const FormData = require('form-data');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;
const NLP_URL = process.env.NLP_SERVICE_URL || 'http://localhost:5001';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(helmet());
app.use(cors({ origin: '*', methods: ['GET', 'POST'] }));
app.use(express.json());

const limiter = rateLimit({ windowMs: 60 * 1000, max: 20 });
app.use('/api/', limiter);

// ── Multer (memory storage — no disk writes) ──────────────────────────────────
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (req, file, cb) => {
    const allowed = [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/pdf',
      'application/msword',
    ];
    if (allowed.includes(file.mimetype) ||
        file.originalname.match(/\.(docx|pdf)$/i)) {
      cb(null, true);
    } else {
      cb(new Error('Only .docx and .pdf files are supported'));
    }
  },
});

// ── Gemini Question Generator ─────────────────────────────────────────────────
async function generateQuestions(skills, sections, entities) {
  if (!GEMINI_API_KEY) {
    return { error: 'GEMINI_API_KEY not configured' };
  }

  const skillsList = skills.slice(0, 20).join(', ');
  const experience = (sections.experience || '').substring(0, 600);
  const education  = (sections.education  || '').substring(0, 300);
  const summary    = (sections.summary    || '').substring(0, 300);
  const orgs       = (entities?.entity_groups?.ORG || []).slice(0, 5).join(', ');

  const prompt = `You are an expert technical interviewer. Based on the following resume information, generate a comprehensive set of interview questions.

**Candidate Skills:** ${skillsList || 'General technical skills'}
**Experience:** ${experience || 'Not specified'}
**Education:** ${education || 'Not specified'}
**Summary:** ${summary || 'Not provided'}
**Previous Organizations:** ${orgs || 'Not specified'}

Generate exactly 16 interview questions in this JSON format (return ONLY valid JSON, no markdown):
{
  "easy": [
    {"id": 1, "question": "...", "topic": "skill name", "hint": "what to look for in answer"}
  ],
  "medium": [
    {"id": 5, "question": "...", "topic": "skill name", "hint": "what to look for in answer"}
  ],
  "hard": [
    {"id": 9, "question": "...", "topic": "skill name", "hint": "what to look for in answer"}
  ],
  "scenario": [
    {"id": 13, "question": "...", "topic": "skill name", "hint": "what to look for in answer"}
  ]
}

Rules:
- 4 easy questions (basic knowledge, definitions, simple usage)
- 4 medium questions (implementation, problem solving, trade-offs)
- 4 hard questions (system design, optimization, architecture)
- 4 scenario questions (real-world situations, "Tell me about a time...")
- Make questions SPECIFIC to the listed skills and experience
- Each question must be unique and valuable`;

  try {
    const response = await axios.post(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`,
      {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.7,
          topK: 40,
          topP: 0.95,
          maxOutputTokens: 3000,
        },
      },
      { headers: { 'Content-Type': 'application/json' }, timeout: 30000 }
    );

    const raw = response.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    // Strip markdown code fences if present
    const cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
    const parsed = JSON.parse(cleaned);
    return parsed;
  } catch (err) {
    console.error('Gemini error:', err.message);
    // Return fallback questions
    return {
      easy: [
        { id: 1, question: `Can you explain your experience with ${skills[0] || 'your primary skill'}?`, topic: skills[0] || 'general', hint: 'Look for clear explanation and depth of understanding' },
        { id: 2, question: 'Walk me through your typical development workflow.', topic: 'workflow', hint: 'Look for structured approach, tools used' },
        { id: 3, question: 'What is your strongest technical skill and why?', topic: 'self-assessment', hint: 'Confidence and clarity of explanation' },
        { id: 4, question: 'How do you stay updated with new technologies?', topic: 'learning', hint: 'Growth mindset indicators' },
      ],
      medium: [
        { id: 5, question: `Describe a challenging project where you used ${skills[1] || skills[0] || 'your skills'}.`, topic: skills[1] || 'experience', hint: 'Problem-solving approach and technical depth' },
        { id: 6, question: 'How do you handle code reviews and feedback?', topic: 'collaboration', hint: 'Team player indicators' },
        { id: 7, question: 'Explain a trade-off you made in a recent project.', topic: 'decision-making', hint: 'Engineering judgment and communication' },
        { id: 8, question: 'How do you approach debugging a complex issue?', topic: 'debugging', hint: 'Systematic thinking and methodology' },
      ],
      hard: [
        { id: 9, question: 'Design a scalable system for handling 1M concurrent users.', topic: 'system design', hint: 'Load balancing, caching, database sharding knowledge' },
        { id: 10, question: `How would you optimize a slow ${skills[0] || 'application'} for performance?`, topic: 'optimization', hint: 'Profiling, bottleneck identification, caching strategies' },
        { id: 11, question: 'How do you ensure security in your applications?', topic: 'security', hint: 'OWASP, authentication, authorization, data protection' },
        { id: 12, question: 'Explain your approach to technical debt management.', topic: 'architecture', hint: 'Balance between velocity and maintainability' },
      ],
      scenario: [
        { id: 13, question: 'Tell me about a time you had to learn a new technology quickly under pressure.', topic: 'adaptability', hint: 'Learning agility and stress management' },
        { id: 14, question: 'Describe a situation where you disagreed with a technical decision. What did you do?', topic: 'conflict resolution', hint: 'Communication and professionalism' },
        { id: 15, question: 'Tell me about your most impactful project and your specific contribution.', topic: 'impact', hint: 'Ownership, measurable results' },
        { id: 16, question: 'Describe a time you mentored someone or helped a teammate solve a problem.', topic: 'mentorship', hint: 'Leadership and communication skills' },
      ],
    };
  }
}

// ── Routes ────────────────────────────────────────────────────────────────────
app.get('/api/health', async (req, res) => {
  let nlpStatus = 'offline';
  try {
    const r = await axios.get(`${NLP_URL}/health`, { timeout: 3000 });
    nlpStatus = r.data;
  } catch (_) {}
  res.json({ backend: 'ok', nlp: nlpStatus, gemini: !!GEMINI_API_KEY });
});

app.post('/api/analyze', upload.single('resume'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded. Use field name "resume".' });
    }

    console.log(`📁 Received: ${req.file.originalname} (${req.file.size} bytes)`);

    // 1. Forward file to Python NLP service
    const form = new FormData();
    form.append('resume', req.file.buffer, {
      filename: req.file.originalname,
      contentType: req.file.mimetype,
    });

    let nlpData;
    try {
      const nlpRes = await axios.post(`${NLP_URL}/analyze`, form, {
        headers: form.getHeaders(),
        timeout: 30000,
        maxContentLength: Infinity,
        maxBodyLength: Infinity,
      });
      nlpData = nlpRes.data;
    } catch (nlpErr) {
      console.error('NLP service error:', nlpErr.message);
      return res.status(502).json({
        error: 'NLP service unavailable. Make sure the Python service is running on port 5001.',
        detail: nlpErr.message,
      });
    }

    // 2. Generate questions with Gemini
    console.log('🤖 Generating interview questions with Gemini...');
    const questions = await generateQuestions(
      nlpData.skills || [],
      nlpData.sections || {},
      nlpData.nlp || {}
    );

    // 3. Return combined result
    const result = {
      filename: req.file.originalname,
      skills: nlpData.skills || [],
      sections: nlpData.sections || {},
      entities: nlpData.nlp?.entity_groups || {},
      pos_analysis: {
        nouns: nlpData.nlp?.nouns || [],
        action_verbs: nlpData.nlp?.action_verbs || [],
        pos_tags: nlpData.nlp?.pos_tags || [],
      },
      questions,
      stats: {
        total_skills: (nlpData.skills || []).length,
        word_count: nlpData.word_count || 0,
        total_questions:
          (questions.easy?.length || 0) +
          (questions.medium?.length || 0) +
          (questions.hard?.length || 0) +
          (questions.scenario?.length || 0),
      },
    };

    console.log(`✅ Analysis complete: ${result.stats.total_skills} skills, ${result.stats.total_questions} questions`);
    res.json(result);

  } catch (err) {
    console.error('Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// ── Error handler ─────────────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'File too large. Maximum size is 10MB.' });
  }
  res.status(400).json({ error: err.message });
});

app.listen(PORT, () => {
  console.log(`🚀 Backend running at http://localhost:${PORT}`);
  console.log(`📡 NLP Service: ${NLP_URL}`);
  console.log(`🤖 Gemini: ${GEMINI_API_KEY ? '✅ configured' : '❌ missing API key'}`);
});
