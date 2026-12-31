---
"@fianto/cli": patch
---

`fianto events tail` no longer follows a redirect: a signed event goes only to the URL passed as `--forward-to`. A server that
answers with a redirect prints `✗ <type> <id> redirect not followed: set --forward-to to the final URL`, and the tail goes on
with the next event. Before, the event and its signature could be sent on to another URL. If your local server redirects
(for example to add a trailing slash), pass the final URL.
