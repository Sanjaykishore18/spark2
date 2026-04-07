from flask import Flask, request, jsonify
from flask_cors import CORS
import spacy
import re
import json
import os
import io
import traceback

# Optional PDF/DOCX support
try:
    from docx import Document
    DOCX_SUPPORT = True
except ImportError:
    DOCX_SUPPORT = False

try:
    import fitz  # PyMuPDF
    PDF_SUPPORT = True
except ImportError:
    PDF_SUPPORT = False

app = Flask(__name__)
CORS(app)

# ── Load spaCy model ──────────────────────────────────────────────────────────
try:
    nlp = spacy.load("en_core_web_sm")
    print("✅ spaCy model loaded successfully")
except Exception:
    print("❌ spaCy model not found. Run: python -m spacy download en_core_web_sm")
    nlp = None

# ── Load skills from JSON DB ──────────────────────────────────────────────────
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
try:
    with open(os.path.join(BASE_DIR, "skills_db.json"), "r") as f:
        _DB = json.load(f)
    SKILLS_SET = set()
    for cat, items in _DB.items():
        if cat != "normalizations":
            SKILLS_SET.update([s.lower() for s in items])
    SKILL_NORMALIZE = {k.lower(): v.lower() for k, v in _DB.get("normalizations", {}).items()}
except FileNotFoundError:
    SKILLS_SET = set()
    SKILL_NORMALIZE = {}

# Inline fallback + extend from DB
INLINE_SKILLS = {
    "python", "java", "javascript", "typescript", "c++", "c#", "c", "go", "golang",
    "rust", "ruby", "php", "swift", "kotlin", "scala", "r", "matlab", "perl",
    "react", "react.js", "angular", "vue", "vue.js", "next.js", "nuxt.js", "svelte",
    "html", "html5", "css", "css3", "tailwind", "tailwindcss", "bootstrap", "sass",
    "scss", "jquery", "redux", "webpack", "vite", "babel",
    "node.js", "nodejs", "express", "express.js", "django", "flask", "fastapi",
    "spring", "spring boot", "laravel", "rails", "asp.net", ".net", "nestjs",
    "graphql", "rest", "restful", "grpc", "websocket", "microservices", "serverless",
    "sql", "mysql", "postgresql", "postgres", "mongodb", "redis", "elasticsearch",
    "cassandra", "dynamodb", "firebase", "supabase", "sqlite", "oracle", "prisma",
    "mongoose", "sequelize", "typeorm", "sqlalchemy",
    "aws", "azure", "gcp", "google cloud", "docker", "kubernetes", "jenkins",
    "ci/cd", "github actions", "terraform", "ansible", "linux", "bash", "nginx",
    "machine learning", "deep learning", "neural networks", "artificial intelligence",
    "tensorflow", "pytorch", "keras", "scikit-learn", "sklearn", "pandas", "numpy",
    "matplotlib", "opencv", "nlp", "natural language processing", "computer vision",
    "reinforcement learning", "bert", "gpt", "langchain", "hugging face",
    "data science", "data analysis", "data engineering", "big data", "hadoop",
    "spark", "kafka", "airflow", "tableau", "power bi",
    "react native", "flutter", "android", "ios", "xamarin", "ionic",
    "git", "github", "gitlab", "jira", "confluence", "figma", "postman", "swagger",
    "jest", "pytest", "selenium", "cypress", "playwright", "tdd", "bdd",
    "oauth", "jwt", "ssl", "cybersecurity",
    "agile", "scrum", "kanban", "leadership", "communication", "teamwork",
    "blockchain", "solidity", "web3", "ethereum",
}
SKILLS_SET.update(INLINE_SKILLS)

INLINE_NORMALIZE = {
    "nodejs": "node.js", "node js": "node.js", "node": "node.js",
    "reactjs": "react", "react js": "react",
    "vuejs": "vue.js", "vue js": "vue.js",
    "angularjs": "angular", "angular js": "angular",
    "ml": "machine learning", "dl": "deep learning",
    "nlp": "natural language processing",
    "js": "javascript", "ts": "typescript",
    "py": "python", "k8s": "kubernetes",
    "postgres": "postgresql", "mongo": "mongodb",
    "aws": "amazon web services", "gcp": "google cloud platform",
    "sklearn": "scikit-learn", "css3": "css", "html5": "html",
}
SKILL_NORMALIZE.update(INLINE_NORMALIZE)


# ── Text Extraction ───────────────────────────────────────────────────────────
def extract_text_from_docx(file_bytes):
    if not DOCX_SUPPORT:
        raise RuntimeError("python-docx not installed")
    doc = Document(io.BytesIO(file_bytes))
    return "\n".join(p.text.strip() for p in doc.paragraphs if p.text.strip())


def extract_text_from_pdf(file_bytes):
    if not PDF_SUPPORT:
        raise RuntimeError("PyMuPDF not installed")
    pdf = fitz.open(stream=file_bytes, filetype="pdf")
    return "\n".join(page.get_text() for page in pdf)


def clean_text(text):
    text = re.sub(r'\s+', ' ', text)
    text = re.sub(r'[^\w\s.,/#+@\-]', ' ', text)
    return text.strip()


# ── NLP Analysis ─────────────────────────────────────────────────────────────
def nlp_analysis(text):
    if not nlp:
        return {"error": "spaCy model not loaded"}

    doc = nlp(text[:5000])

    pos_tags = [
        {"text": t.text, "lemma": t.lemma_, "pos": t.pos_, "tag": t.tag_}
        for t in doc
        if not t.is_stop and not t.is_punct and t.text.strip()
    ]

    nouns = list(set(t["text"] for t in pos_tags if t["pos"] in ["NOUN", "PROPN"]))[:50]
    action_verbs = list(set(t["text"] for t in pos_tags if t["pos"] == "VERB"))[:30]

    entity_groups = {"PERSON": [], "ORG": [], "GPE": [], "DATE": [], "PRODUCT": [], "EVENT": []}
    entities = []
    for ent in doc.ents:
        entities.append({"text": ent.text, "label": ent.label_,
                         "description": spacy.explain(ent.label_) or ent.label_})
        if ent.label_ in entity_groups:
            entity_groups[ent.label_].append(ent.text)

    noun_chunks = [chunk.text.lower().strip() for chunk in doc.noun_chunks]

    return {
        "pos_tags": pos_tags[:100],
        "nouns": nouns,
        "action_verbs": action_verbs,
        "entities": entities[:50],
        "entity_groups": entity_groups,
        "noun_chunks": noun_chunks[:60],
    }


# ── Skill Extraction ──────────────────────────────────────────────────────────
def normalize_skill(skill):
    s = skill.lower().strip()
    return SKILL_NORMALIZE.get(s, s)


def extract_skills(text, noun_chunks=None):
    text_lower = text.lower()
    found = set()

    for skill in SKILLS_SET:
        pattern = r'\b' + re.escape(skill) + r'\b'
        if re.search(pattern, text_lower):
            found.add(normalize_skill(skill))

    if noun_chunks:
        for chunk in noun_chunks:
            chunk_lower = chunk.lower().strip()
            if chunk_lower in SKILLS_SET:
                found.add(normalize_skill(chunk_lower))

    return sorted(found)


# ── Section Extraction ────────────────────────────────────────────────────────
def extract_sections(text):
    sections = {"experience": "", "education": "", "skills": "",
                "summary": "", "projects": "", "certifications": ""}

    section_patterns = {
        "experience": r'(work\s+experience|professional\s+experience|employment|experience)',
        "education":  r'(education|academic|qualification)',
        "skills":     r'(skills|technical\s+skills|core\s+competencies|technologies)',
        "summary":    r'(summary|objective|profile|about)',
        "projects":   r'(projects|portfolio)',
        "certifications": r'(certifications?|certificates?|credentials?|courses?)',
    }

    lines = text.split('\n')
    current_section = None
    section_content = {}

    for line in lines:
        ls = line.strip()
        if not ls:
            continue

        matched = None
        for section, pattern in section_patterns.items():
            if re.match(pattern, ls.lower()):
                matched = section
                break

        if matched:
            current_section = matched
            section_content.setdefault(current_section, [])
        elif current_section:
            section_content.setdefault(current_section, []).append(ls)

    for sec, content in section_content.items():
        sections[sec] = ' '.join(content[:50])

    return sections


# ── Routes ────────────────────────────────────────────────────────────────────
@app.route('/health', methods=['GET'])
def health():
    return jsonify({
        "status": "ok",
        "spacy_loaded": nlp is not None,
        "docx_support": DOCX_SUPPORT,
        "pdf_support": PDF_SUPPORT,
        "skills_count": len(SKILLS_SET)
    })


@app.route('/analyze', methods=['POST'])
def analyze():
    """
    Accepts both:
      - multipart/form-data with field 'resume' (.docx / .pdf)
      - application/json with field 'text'
    """
    try:
        text = None

        # ── File upload ──
        if 'resume' in request.files:
            file = request.files['resume']
            fname = file.filename.lower()
            raw = file.read()
            if fname.endswith('.docx'):
                text = extract_text_from_docx(raw)
            elif fname.endswith('.pdf'):
                text = extract_text_from_pdf(raw)
            else:
                return jsonify({"error": "Only .docx and .pdf are supported"}), 400

        # ── JSON text ──
        elif request.is_json:
            data = request.get_json()
            text = data.get('text', '')
        else:
            return jsonify({"error": "Send a file (field: resume) or JSON with { text }"}), 400

        if not text or not text.strip():
            return jsonify({"error": "Could not extract text from the provided input"}), 400

        clean = clean_text(text)
        print(f"📝 Analyzing resume ({len(clean)} chars)...")

        nlp_result = nlp_analysis(clean)
        skills = extract_skills(clean, nlp_result.get("noun_chunks", []))
        sections = extract_sections(clean)

        print(f"🎯 Found {len(skills)} skills")

        return jsonify({
            "skills": skills,
            "sections": sections,
            "nlp": nlp_result,
            "word_count": len(clean.split()),
            "char_count": len(clean),
        })

    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


if __name__ == '__main__':
    print("🚀 NLP Service starting on port 5001...")
    app.run(host='0.0.0.0', port=5001, debug=True)
