#!/bin/bash

set -euxo pipefail

npm run prisma:migrate-deploy
npm run prisma:seed
npm run migrate:lexical-y-layout
npm run migrate:table-widths
npm run backfill:link-content
# With npm, the site isn't told when Docker stops the container.
exec node -r dotenv-expand/config build
