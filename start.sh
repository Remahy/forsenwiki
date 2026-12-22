#!/bin/bash

set -euxo pipefail

npm run prisma:migrate-deploy
npm run prisma:seed
npm run migrate:lexical-y-layout
npm run migrate:table-widths
npm run backfill:link-content
npm run start
