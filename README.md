# Plateforme locale de gestion des présences et des pauses

Application complète : **FastAPI + PostgreSQL + WebSockets** (backend), **React + TypeScript + Tailwind** (interface),
exports **Excel (OpenPyXL)**, déploiement **Docker Compose**. Fonctionne sur votre réseau local, sans Internet une fois les images construites.

## Architecture

```
Navigateurs (LAN) ──► nginx :80 ─┬─ /        interface React (fichiers statiques)
                                 ├─ /api/*   ─► FastAPI :8000 ─► PostgreSQL
                                 └─ /ws      ─► WebSocket (temps réel)
Service « backup » : pg_dump quotidien dans ./backups (14 jours conservés)
```

| Dossier | Rôle |
|---|---|
| `backend/app/models.py` | Tables : utilisateurs, sessions, pointages, pauses, notifications, journaux, jours fériés, congés |
| `backend/app/services.py` | **Tous les calculs d'heures** (présence, pauses, effectif, retard, heures sup.) côté serveur |
| `backend/app/monitor.py` | Tâche de fond : dépassements de pause + alertes de retard (toutes les 15 s) |
| `backend/app/routers/` | API : auth, users, attendance, breaks, dashboard, reports (Excel), misc |
| `frontend/src/pages/` | Écrans : agent, tableau de bord, pauses, agents/équipes, historique, stats, rapports, calendrier, journaux, paramètres |

## Installation sur Ubuntu Server

```bash
# 1. Docker
sudo apt update && sudo apt install -y ca-certificates curl
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER && newgrp docker

# 2. Projet
unzip presences.zip && cd presences
cp .env.example .env
nano .env                       # changez mots de passe, SECRET_KEY (openssl rand -hex 32) et TIMEZONE

# 3. Lancement
docker compose up -d --build
docker compose ps               # les 4 services doivent être « running »

# 4. Pare-feu (si ufw est actif)
sudo ufw allow 80/tcp
```

Ouvrez `http://IP_DU_SERVEUR` (ex. `http://192.168.1.100`) depuis n'importe quel poste du réseau.
Connexion initiale : l'identifiant et le mot de passe de `ADMIN_USERNAME` / `ADMIN_PASSWORD` dans `.env`.
**Changez ce mot de passe dès la première connexion** (Paramètres).

Conseil : réservez une IP fixe au serveur (DHCP statique sur le routeur ou netplan).

## Prise en main

1. **Équipes** : *Agents et équipes → Équipes et services*.
2. **Comptes** : *Nouveau compte* (responsables, puis agents avec horaires et jours de travail).
3. **Pauses** : *Paramètres* → durée et période de chaque pause (20 min / 1 h / 20 min par défaut).
4. **Jours fériés et congés** : page *Calendrier*.
5. L'agent pointe, demande une pause ; l'administrateur reçoit la demande en direct, l'accepte ; l'agent démarre le chronomètre puis clique « Je suis de retour ».
6. **Rapports** : *Rapports Excel* (agent, équipe, jour, semaine, mois ou période libre).

## Règles appliquées par le serveur

- Pause demandable seulement si l'agent a pointé, n'a pas terminé sa journée, n'a aucune autre pause en cours/en attente, n'a pas déjà pris cette pause et est dans la période autorisée.
- Une pause n'est terminée qu'au clic « Je suis de retour » ; départ impossible tant qu'une pause est en cours.
- Dépassement détecté par le serveur (alerte à l'admin, au responsable et à l'agent, badge rouge).
- Responsable : voit ses agents ; ne décide des pauses que si l'administrateur a coché l'autorisation.
- Les heures viennent de l'horloge du serveur ; le navigateur ne fait qu'afficher. Correction d'un pointage : administrateur seulement, avec motif obligatoire, tracée dans le journal d'audit.

## Sécurité

Mots de passe hachés avec bcrypt ; JWT avec sessions révoquables côté serveur (déconnexion, désactivation, changement de mot de passe) ; limitation à 5 échecs de connexion / 5 min ; validation Pydantic côté serveur et contrôles côté interface ; jeton stocké en `sessionStorage` (effacé à la fermeture de l'onglet).
Pour du HTTPS sur le LAN, placez un certificat sur nginx (ou un reverse proxy type Caddy) ; l'application détecte `wss://` automatiquement.

## Sauvegarde et restauration

```bash
ls backups/                                   # une sauvegarde par jour
# Sauvegarde manuelle
docker compose exec -T db pg_dump -U presences presences | gzip > backups/manuel.sql.gz
# Restauration
gunzip -c backups/presences_XXXX.sql.gz | docker compose exec -T db psql -U presences presences
```
Copiez régulièrement `backups/` vers un autre disque ou une autre machine.

## Exploitation

```bash
docker compose logs -f backend      # journaux
docker compose restart              # redémarrer
git pull / nouveau zip, puis : docker compose up -d --build   # mise à jour (les données sont conservées)
docker compose down                 # arrêt (ajoutez -v pour SUPPRIMER aussi la base)
```

## Développement local (sans Docker)

```bash
cd backend && python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
DATABASE_URL=sqlite:///./dev.db uvicorn app.main:app --reload     # API sur :8000
python tests/smoke.py                                             # test de bout en bout
cd ../frontend && npm install && npm run dev                      # interface sur :5173
```

## Limites connues

- Les heures sont affichées dans le fuseau du navigateur : gardez tous les postes sur le même fuseau que le serveur.
- Les horaires de nuit sont gérés pour le calcul du retard et des heures prévues, mais les statistiques rattachent la journée à la date d'arrivée.
