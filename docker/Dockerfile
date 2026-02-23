# Use the official Bun image
FROM oven/bun:1

WORKDIR /app

# 1. Install dependencies first (for better caching)
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

# 2. Copy the rest of the project
# Note: .dockerignore will handle excluding node_modules/ etc.
COPY . .

# 3. Setup the CLI
# We make the entrypoint executable and link it to the path
RUN chmod +x /app/src/cli/index.ts
RUN ln -s /app/src/cli/index.ts /usr/local/bin/neus

# 4. Expose the Protocol Node (22123) and Gateway (3000) ports
EXPOSE 22123
EXPOSE 3000

# Default command (can be overridden in docker-compose)
CMD ["neus", "serve"]
