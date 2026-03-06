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

# 4. Ensure the non-root 'bun' user owns the app directory
# This prevents 'protected' files in volumes
RUN chown -R bun:bun /app

# 5. Expose ports
EXPOSE 22123
EXPOSE 23221

# Default user
USER bun

# Default command
CMD ["neus", "serve"]
