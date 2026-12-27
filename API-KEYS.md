# API keys for “Edit it for me”

The app works with one AI, and falls back to the next ticked one when it doesn't answer. You don't need all of these.

**You already have:** Gemini, Groq and OpenRouter (free).
**Best next step:** a Claude key for the most careful edits, or NVIDIA and Z.ai as more free backups.

## How to add a key

1. Open the link, sign in, and create a key. Copy it straight away: most sites show it only once.
2. Open the file `backend/.env` in Notepad.
3. Put the key on its own line, without spaces or quotes, for example `ZAI_API_KEY=your-key-here`. If the name is already there, replace what is after `=`.
4. Save, close the app, and open `start.bat` again.
5. Open **Edit it for me**. The AI now shows “Free” or its price instead of “Needs a key”. Tick it.

Never share a key or put it in a chat, a screenshot or GitHub. `backend/.env` stays on this computer. If a key leaks, delete it on the same page and make a new one.

## Free

| AI | Where to get the key | Name in `backend/.env` | Good to know |
|---|---|---|---|
| Gemini Flash ✅ | [aistudio.google.com/apikey](https://aistudio.google.com/apikey) | `GEMINI_API_KEY` | Free every day. It also sees pictures, so it studies the trailers |
| Groq ✅ | [console.groq.com/keys](https://console.groq.com/keys) | `GROQ_API_KEY` | Very fast, small free limit. Also writes down what you say |
| OpenRouter ✅ | [openrouter.ai/keys](https://openrouter.ai/keys) | `OPENROUTER_API_KEY` | 50 requests a day; 1,000 after a one-time $10 top-up |
| NVIDIA | [build.nvidia.com](https://build.nvidia.com) | `NVIDIA_API_KEY` | Open any model and choose to get an API key |
| Z.ai (GLM) | [z.ai API keys](https://z.ai/manage-apikey/apikey-list) | `ZAI_API_KEY` | GLM Flash is free, one request at a time |
| Cloudflare | [API tokens](https://dash.cloudflare.com/profile/api-tokens) | `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` | Needs both. The token needs the “Workers AI” permission; the account ID is in your Cloudflare dashboard |
| SambaNova | [cloud.sambanova.ai/apis](https://cloud.sambanova.ai/apis) | `SAMBANOVA_API_KEY` | 20 requests a day |
| Cohere | [dashboard.cohere.com/api-keys](https://dashboard.cohere.com/api-keys) | `COHERE_API_KEY` | 1,000 calls a month. Trial keys are for non-commercial use only |
| Mistral | [console.mistral.ai/api-keys](https://console.mistral.ai/api-keys) | `MISTRAL_API_KEY` | Works only if your account still has free access |

✅ = already set up here.

## Paid

A Claude, ChatGPT, Gemini or Grok **subscription does not include an API key's usage**: the API is paid separately, for what you use. Set a monthly spending limit on the site when you add money.

| AI | Where to get the key | Name in `backend/.env` | About, for one edit plan |
|---|---|---|---|
| Claude Opus 5.6 | [platform.claude.com](https://platform.claude.com/settings/keys) | `ANTHROPIC_API_KEY` | $0.10 |
| Claude Sonnet 5.6 | the same key | `ANTHROPIC_API_KEY` | $0.05 |
| Gemini Pro | [aistudio.google.com/apikey](https://aistudio.google.com/apikey) | `GEMINI_API_KEY` | $0.06, after you switch on billing for that key |
| Grok 4.7 | [console.x.ai](https://console.x.ai) | `XAI_API_KEY` | $0.03 |
| ChatGPT (GPT-6 Sol) | [platform.openai.com](https://platform.openai.com/api-keys) | `OPENAI_API_KEY` | $0.05 |

One edit asks the AI several times (plan, matching, your review, online reviews, and each new trailer once), so count on a few times these amounts. Prices and free limits were noted in November and December 2026 and change often: check the site before you pay.

**One key for all paid ones:** money on OpenRouter also opens Gemini Pro, Grok and ChatGPT here, without their own keys. Claude needs its own key.
