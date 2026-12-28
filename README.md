# Developer Help Bot

A beginner Python NLP chatbot with optional Gemini AI answers in the background.
It uses tokenization, stop word removal, simple stemming, keyword matching, and a strict Python-only Gemini prompt.

## Setup Gemini AI
1. Get a free API key from Google AI Studio: https://aistudio.google.com/apikey
2. Copy `.env.example` to `.env` and paste your key:
   ```
   GEMINI_API_KEY=your_actual_key_here
   GEMINI_MODEL=gemini-flash-lite-latest
   ```
3. You don't need to restart the server after saving `.env` — it re-reads the file automatically.

## Run
- **Web app (with Gemini backend):** `py server.py` (then open http://127.0.0.1:8000)
- **Terminal version:** `py bot.py`
  *(If `python` works on your system, you can use `python` instead of `py`.)*

## Topic Scope
The AI tutor only answers beginner Python questions (variables, lists, loops, functions, strings, files, basic errors) and documents `def ...` function lines. Out-of-topic questions are politely refused.

## Security Note
`server.py` keeps your `.env` file on the backend and only serves `index.html`, `style.css`, and `script.js` to the browser, so your API key is never exposed in frontend code.
