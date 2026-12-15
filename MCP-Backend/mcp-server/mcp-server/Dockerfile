# Image de base Python
FROM python:3.12-slim

# Configuration de Python
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

# Dossier de travail
WORKDIR /app

# Installation des dépendances Python
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copie du serveur MCP
COPY server.py .

# Création d'un utilisateur non-root
RUN useradd --create-home appuser
USER appuser

# Configuration réseau
ENV MCP_HOST=0.0.0.0
ENV MCP_PORT=8200

EXPOSE 8200

# Démarrage du serveur MCP
CMD ["python", "server.py"]
