# The backend: data, posting, videos. Built from the backend folder (see compose.yml).
FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates fontconfig fonts-dejavu-core fonts-noto-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY prisma/schema.prisma prisma/schema.prisma
RUN npx prisma generate
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src src
RUN npx nest build
RUN mkdir -p db data uploads public .cache && chown node:node /app db data uploads public .cache
ENV NODE_ENV=production PORT=3000 DATABASE_URL=file:/app/db/dev.db IG_TOKEN_FILE=/app/data/instagram-token.json TZ=Asia/Kolkata
USER node
EXPOSE 3000
# the database is made, or gets what a newer version needs; a change that would lose data stops here instead
CMD ["sh", "-c", "node_modules/.bin/prisma db push --skip-generate && exec node dist/main"]
