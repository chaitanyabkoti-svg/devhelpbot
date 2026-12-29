import re

from ai import REFUSAL_TEXT, ask_gemini, is_configured

# Knowledge base: keywords and answers (also used for the NLP trace and offline fallback)
data = [
    ("hello", "Hello! Ask me a Python question."),
    ("hi", "Hello! Ask me a Python question."),
    ("variable", "A variable stores a value. Example: x = 10"),
    ("function", "A function is reusable code. Example: def show(): print('Hi')"),
    ("loop", "A loop repeats code. Example: for i in range(5): print(i)"),
    ("list", "A list stores many values. Example: a = [1, 2, 3]"),
    ("read file", "Use: print(open('data.txt').read())"),
    ("reverse string", "Use: text[::-1]"),
    ("nameerror", "NameError: you used a name before creating it."),
    ("syntaxerror", "SyntaxError: check for a missing colon, bracket or quote."),
    ("thanks", "You're welcome!"),
]

stop_words = ["a", "an", "the", "is", "are", "i", "to", "do", "what", "how", "me"]
LOCAL_ONLY_KEYWORDS = {"hello", "hi", "thanks"}


# NLP preprocessing
def tokenize(text):
    text = text.lower().replace(" error", "error")
    return re.findall(r"[a-z]+", text)


def clean(text):
    words = [w for w in tokenize(text) if w not in stop_words]  # stop word removal
    return set(w.rstrip("s") for w in words)                   # simple stemming


def analyze(question):
    tokens = tokenize(question)
    removed = [w for w in tokens if w in stop_words]
    words = clean(question)
    best_score, best_answer, best_match = 0.0, "Sorry, I don't know that.", "none"
    for keywords, answer in data:
        keys = clean(keywords)
        if not keys:
            continue
        score = len(words & keys) / len(keys)
        if score > 0.5 and score > best_score:
            best_score, best_answer, best_match = score, answer, keywords
    return {
        "tokens": tokens,
        "removed": removed,
        "stemmed": sorted(words),
        "best_match": best_match,
        "score": round(best_score * 100),
        "answer": best_answer,
    }


# Find the best matching local answer
def get_answer(question):
    return analyze(question)["answer"]


# Make simple documentation for a function line
def document(line):
    match = re.search(r"def\s+(\w+)\((.*)\)", line)
    if not match:
        return None
    name, inputs = match.groups()
    return f"Function name: {name}\nInputs: {inputs or 'none'}\nPurpose: {name.replace('_', ' ')}"


def reply_to(message, history=None):
    """Unified reply handler used by both the web server and terminal mode."""
    text = message.strip()
    if not text:
        return {
            "reply": "Please type a Python question.",
            "source": "Local",
            "on_topic": True,
            "trace": analyze(""),
            "ai_configured": is_configured(),
        }

    trace = analyze(text)
    lower = text.lower()

    if lower == "bye":
        return {
            "reply": "Goodbye!",
            "source": "Local",
            "on_topic": True,
            "trace": trace,
            "ai_configured": is_configured(),
        }

    if text.startswith("def "):
        doc = document(text)
        return {
            "reply": doc or "Type like this: def add(a, b):",
            "source": "Function documenter",
            "on_topic": True,
            "trace": trace,
            "matched_def": bool(doc),
            "ai_configured": is_configured(),
        }

    # Instant replies for simple greetings/thanks to save free-tier API quota
    if trace["best_match"] in LOCAL_ONLY_KEYWORDS and len(trace["stemmed"]) == 1:
        return {
            "reply": trace["answer"],
            "source": "Local knowledge base",
            "on_topic": True,
            "trace": trace,
            "ai_configured": is_configured(),
        }

    # Ask Gemini AI when configured in .env
    ai_result = ask_gemini(text, history=history)
    if ai_result["ok"]:
        return {
            "reply": ai_result["reply"],
            "source": "Gemini AI" if ai_result["on_topic"] else "Out of topic (blocked)",
            "on_topic": ai_result["on_topic"],
            "trace": trace,
            "model": ai_result["model"],
            "ai_configured": True,
        }

    # Graceful fallback when API key isn't set or an API error occurs
    if ai_result["reason"] == "missing_key":
        if trace["score"] > 50:
            return {
                "reply": trace["answer"],
                "source": "Local knowledge base (add GEMINI_API_KEY in .env for AI)",
                "on_topic": True,
                "trace": trace,
                "ai_configured": False,
            }
        return {
            "reply": "AI is not configured yet. Add GEMINI_API_KEY in .env (local) or in Vercel Project Settings → Environment Variables, then redeploy.",
            "source": "Local fallback (GEMINI_API_KEY not set)",
            "on_topic": True,
            "trace": trace,
            "ai_configured": False,
        }

    if trace["score"] > 50:
        return {
            "reply": trace["answer"],
            "source": f"Local fallback ({ai_result['reason']})",
            "on_topic": True,
            "trace": trace,
            "ai_configured": True,
        }

    return {
        "reply": ai_result.get("error", "Sorry, the AI service is unavailable right now."),
        "source": f"Gemini error ({ai_result['reason']})",
        "on_topic": True,
        "trace": trace,
        "ai_configured": True,
    }


if __name__ == "__main__":
    status = "Gemini AI enabled" if is_configured() else "local mode (add GEMINI_API_KEY in .env for AI)"
    print(f"Developer Help Bot - {status} (type bye to stop)")
    history = []
    while True:
        user = input("You: ")
        if user.strip().lower() == "bye":
            print("Bot: Goodbye!")
            break
        result = reply_to(user, history=history)
        print("Bot:", result["reply"])
        history.append({"role": "user", "text": user})
        history.append({"role": "model", "text": result["reply"]})
