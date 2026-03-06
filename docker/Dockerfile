# Use the official Bun image
FROM oven/bun:1

WORKDIR /app

# 1. Install dependencies first (for better caching)
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

# 2. Copy the rest of the project
# Note: .dockerignore will handle excluding node_modules/ etc.
COPY . .

# 3. Setup the CLI and Entrypoint
RUN chmod +x /app/src/cli/index.ts
RUN ln -s /app/src/cli/index.ts /usr/local/bin/neus
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

# 4. Expose the Protocol Node (22123) and Gateway (23221) ports
EXPOSE 22123
EXPOSE 23221

# Default command (can be overridden in docker-compose)
CMD ["neus", "serve"]
