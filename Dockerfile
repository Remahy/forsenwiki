FROM node:24.22.1-slim AS base

RUN apt-get update && \
    apt-get upgrade -y && \
    apt-get install -y git

FROM base AS deps

WORKDIR /app

COPY package*.json .

RUN npm ci

FROM deps AS build

WORKDIR /app

COPY . .

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/package*.json .

RUN npm run build
RUN npm prune --omit=dev

FROM base AS runtime

WORKDIR /app

# Used for prisma migrations
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/prisma.config.ts ./prisma.config.ts
COPY --from=build /app/src/generated ./src/generated
COPY --from=build /app/src/lib/version.txt ./src/lib/version.txt
COPY --from=build /app/src/lib/constants/constants.js ./src/lib/constants/constants.js
COPY --from=build /app/src/lib/constants/activity.js ./src/lib/constants/activity.js
COPY --from=build /app/src/lib/constants/content.js ./src/lib/constants/content.js
COPY --from=build /app/src/lib/constants/table.js ./src/lib/constants/table.js
COPY --from=build /app/src/lib/utils/externalLink.js ./src/lib/utils/externalLink.js
COPY --from=build /app/src/lib/utils/hashLink.server.js ./src/lib/utils/hashLink.server.js

# Used by start.sh
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/src/lib/y/layout.js ./src/lib/y/layout.js
COPY --from=build /app/src/lib/y/utils.js ./src/lib/y/utils.js
COPY --from=build /app/src/lib/worker/keepAliveWorker.js ./src/lib/worker/keepAliveWorker.js
COPY --from=build /app/src/lib/worker/migrateTableWidths/worker.js ./src/lib/worker/migrateTableWidths/worker.js

# Used by scripts/checkUploads.js
COPY --from=build /app/src/lib/s3 ./src/lib/s3
COPY --from=build /app/src/lib/constants/image.js ./src/lib/constants/image.js
COPY --from=build /app/src/lib/constants/fileErrorCodes.js ./src/lib/constants/fileErrorCodes.js
COPY --from=build /app/src/lib/errors/ErrorWithCode.js ./src/lib/errors/ErrorWithCode.js

COPY --from=build /app/build ./build
COPY --from=build /app/.env ./.env
COPY --from=build /app/package*.json .
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/start.sh ./start.sh

COPY --chmod=0755 ./start.sh ./start.sh

ENTRYPOINT ["bash", "./start.sh"]
