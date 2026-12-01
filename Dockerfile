# One container, no dependencies to install.
FROM node:20-alpine
WORKDIR /app
COPY index.html server.js README.md screenshot.png ./
COPY api ./api
ENV PORT=3000
EXPOSE 3000
CMD ["node", "server.js"]
