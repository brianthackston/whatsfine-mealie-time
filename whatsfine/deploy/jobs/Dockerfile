# The scheduled jobs on the server (../README.md, "On The-Lab"): Node, git,
# Obsidian's own headless client and pnpm. The code is mounted, not copied.
# The full image, not slim: it already has git and ssh.
FROM node:22
RUN npm install -g obsidian-headless@0.0.14 pnpm@11.25.0
# Everything the jobs create (the vault copy, logs, sign-ins) is private.
RUN printf '#!/bin/sh\numask 077\nexec node /app/fork/whatsfine/deploy/run.mjs "$@"\n' > /usr/local/bin/job && chmod 755 /usr/local/bin/job
USER node
WORKDIR /home/node
ENTRYPOINT ["job"]
