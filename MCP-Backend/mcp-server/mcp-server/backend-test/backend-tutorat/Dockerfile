# Image de base Node.js
FROM node:22-bookworm-slim

# Installation des dépendances système nécessaires à Prisma
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Dossier de travail dans le conteneur
WORKDIR /app

# Copie des fichiers de dépendances
COPY package.json package-lock.json ./

# Copie du schéma et des migrations Prisma
COPY prisma ./prisma

# Installation des dépendances Node.js
RUN npm ci

# Génération du client Prisma
RUN npm run db:generate

# Copie du code source
COPY . .

# Compilation du backend TypeScript
RUN npm run build

# Configuration de l'environnement de production
ENV NODE_ENV=production

# Port du backend
EXPOSE 8001

# Exécution avec un utilisateur non-root
USER node

# Démarrage du backend
CMD ["npm", "start"]
