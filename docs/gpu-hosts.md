# GPU hosts

[README](../README.md) · [Commands](commands.md) · [How it works](how-it-works.md) · [Workers](workers.md) · [Terms of use](terms-of-use.md) · [Output filters](output-filters.md) · [Dashboard](dashboard.md) · [Pause and decisions](pause-and-decisions.md) · [GPU hosts](gpu-hosts.md) · [Manual relay](manual-relay.md)

A GPU notebook can serve as a text worker: an OpenAI-compatible server behind a tunnel, registered for the length of the session. No lasting free GPU is promised: Lightning AI and Modal allow hosting this server, but their GPU is a credit, not an entitlement (terms of each tier: [Platform terms](#platform-terms)).

1. In the notebook, paste `scripts/hote-cellule.sh` into a `%%bash` cell, or run it in a terminal (`bash hote-cellule.sh`). It detects the VRAM (`nvidia-smi`, total across GPUs), picks the GGUF model that fits (table below), takes `llama-server` from the PATH or the prebuilt CUDA binary of the latest llama.cpp release (failing that, it builds it if it finds `nvcc`, `cmake` and `git`), downloads the model, starts `llama-server` with a generated key (`--api-key`, `openssl rand -hex 24`), refuses to open the tunnel if the server answers without a key, opens a `cloudflared` tunnel without an account (`trycloudflare.com` address) and prints the command to copy.
2. On the nissya machine, paste that command: `node nissya.mjs hote ajouter gpu https://….trycloudflare.com/v1 --cle … --modele … --contexte …`.
3. `hote etat` probes each host (reachable, failures, model, context, key yes or no); `hote retirer gpu` removes it. Without `--modele`, nissya reads the model the server advertises.

| Total VRAM | Model (GGUF, unsloth repositories) | Context |
|---|---|---|
| 3,800 to 7,000 MiB | gemma-4-E2B-it Q4_K_M (3.1 GB) | 8,192 |
| up to 11,000 MiB | gemma-4-E4B-it Q4_K_M (5.0 GB) | 8,192 |
| up to 22,000 MiB | gemma-4-12b-it Q4_K_M (7.1 GB) | 16,384 |
| up to 36,000 MiB | gemma-4-26B-A4B-it UD-Q4_K_M (17 GB) | 16,384 |
| 36,000 MiB and more | gemma-4-26B-A4B-it UD-Q5_K_M (21 GB) | 32,768 |

- Ephemeral: `journal/hotes.json` (ignored by git; the key is stored in plain text, mode 0600 outside Windows). Each host becomes the worker `hote-<nom>` (type `openai`, `entraine: false`), last in the texte, resumer and carte profiles (not relire); a configured worker with the same name takes precedence.
- Probed before each use (`GET <url>/models` with the key, 8 s): if unreachable, key refused or server error (a stopped tunnel answers 530), it is skipped. After 3 consecutive failures (probe or call; a quota limit does not count) it is removed; a successful call resets the counter. A quick tunnel's address changes on every launch: the host disappears on its own after the notebook session.
- Same limits, log and quotas as the other workers: estimated limits (none until written), quota pause, cached answers (the cache key ignores hosts), `--via hote-gpu`, `--discret`.
- Privacy: `entraine: false` means the model learns nothing from your data; the notebook platform and Cloudflare see the traffic, and therefore the code and text sent. A quick tunnel is meant "for testing and development", with no availability guarantee (Cloudflare documentation, 13/12/2026). No secrets and no confidential code.
- Lock: llama-server requires the key on all its routes except `/health`; `--no-webui` removes the chat interface from the public address.
- Verified without a GPU (`test/essai-hotes.mjs`): registration, probe, removal after 3 failures, quota, key, cache, and the script with fake `nvidia-smi`, `llama-server`, `cloudflared` and `curl`. Not verified: downloading the binary and the models, startup on a real GPU, tunnel stability.
- Left to the user: create the platform account (Lightning AI: non-virtual phone number; Modal: payment method and a set budget), start a notebook with a GPU, paste the script, copy the printed command.

## Platform terms

Free GPU hosts (official terms read on 13/12/2026): hosting an inference server behind a tunnel is excluded on Colab (its FAQ forbids web services unrelated to interactive computing, remote shells, remote proxies and bypassing the notebook interface), on Kaggle (personal use; the usage policy targets any activity unrelated to data science), on SageMaker Studio Lab (training and teaching, no production workloads) and on Hugging Face ZeroGPU (Gradio only, GPU only inside a decorated function, 5 minutes per day). Allowed: Lightning AI (token-protected public ports and a documented vLLM server; but the free plan has no lasting GPU: one-time sign-up credits, one account per person, non-virtual phone number) and Modal (inference is the product; $30 of credit per month, but a payment method is required and overage is billed: set a budget). No lasting free GPU: Oracle (Always Free without GPU), Azure for Students ($100 for 12 months) and Google Cloud ($300 for 90 days); Paperspace: free GPU reserved for public projects, no guarantee, terms silent on hosting, not retained.
