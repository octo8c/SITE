/* ==========================================================================
   PROJETS — alimentent le réseau de neurones et la grille.
   --------------------------------------------------------------------------
   Le réseau est construit automatiquement :
     couche d'entrée  = domaines   (DOMAINS)
     couche cachée    = technologies (champ `stack` des projets)
     couche de sortie = projets
   Ajoutez / retirez des projets ici, le graphe se recalcule tout seul.

   ⚠️  Les projets ci-dessous sont des EXEMPLES : remplacez-les par les vôtres.
   ========================================================================== */

export const DOMAINS = {
  ia: { label: 'Intelligence Artificielle', short: 'IA' },
  web: { label: 'Développement Web', short: 'Web' },
  sys: { label: 'Backend & Systèmes', short: 'Systèmes' },
  data: { label: 'Data Engineering', short: 'Data' },
};

export const PROJECTS = [
  {
    id: 'portfolio',
    title: 'Portfolio neuronal',
    subtitle: 'Ce site : un réseau de neurones navigable et un assistant LLM',
    year: 2026,
    status: 'En production',
    domains: ['web', 'ia'],
    stack: ['Go', 'OpenRouter', 'LLM', 'JavaScript', 'WebGL'],
    description: [
      "Un portfolio pensé comme un système vivant : chaque projet est un neurone de sortie, chaque technologie un neurone caché, et les signaux qui circulent illustrent comment mes compétences se combinent.",
      "Le backend en Go relaie les conversations vers un LLM via OpenRouter ; le frontend est écrit sans framework — shader WebGL, moteur de rendu Canvas 2D avec projection 3D et simulation physique maison.",
    ],
    highlights: [
      'Rendu 3D perspective + simulation de forces écrite à la main',
      'Streaming des réponses du LLM (SSE)',
      'Zéro dépendance côté frontend',
    ],
    links: { github: '#', demo: '#' },
  },
  {
    id: 'rag',
    title: 'Assistant documentaire RAG',
    subtitle: 'Questions-réponses sur une base documentaire interne',
    year: 2026,
    status: 'Terminé',
    domains: ['ia', 'data'],
    stack: ['Python', 'LLM', 'Embeddings', 'PostgreSQL', 'FastAPI'],
    description: [
      "Pipeline de Retrieval-Augmented Generation : ingestion de documents, découpage sémantique, indexation vectorielle puis génération de réponses sourcées.",
      "Évaluation automatique de la pertinence des réponses et citations cliquables vers les passages d'origine.",
    ],
    highlights: ['Recherche hybride vectorielle + plein texte', 'Réponses citant leurs sources', 'API REST documentée'],
    links: { github: '#' },
  },
  {
    id: 'vision',
    title: 'Classification d’images',
    subtitle: 'Réseau convolutif entraîné de zéro',
    year: 2025,
    status: 'Terminé',
    domains: ['ia'],
    stack: ['Python', 'PyTorch', 'CNN', 'Docker'],
    description: [
      "Conception, entraînement et évaluation d'un CNN pour la classification d'images, de l'augmentation de données jusqu'au déploiement d'un modèle servi par API.",
    ],
    highlights: ['Augmentation de données & régularisation', 'Suivi des métriques d’entraînement', 'Modèle conteneurisé'],
    links: { github: '#' },
  },
  {
    id: 'microservices',
    title: 'Plateforme microservices',
    subtitle: 'Services Go communiquant en gRPC',
    year: 2025,
    status: 'Terminé',
    domains: ['sys'],
    stack: ['Go', 'gRPC', 'Docker', 'PostgreSQL', 'Kubernetes'],
    description: [
      "Architecture distribuée composée de services indépendants, observables et déployés sur Kubernetes, avec une passerelle HTTP unique.",
    ],
    highlights: ['Communication gRPC typée', 'Déploiement Kubernetes', 'Tests d’intégration automatisés'],
    links: { github: '#' },
  },
  {
    id: 'dashboard',
    title: 'Dashboard temps réel',
    subtitle: 'Visualisation de métriques en direct',
    year: 2025,
    status: 'Terminé',
    domains: ['web', 'data'],
    stack: ['TypeScript', 'React', 'WebSocket', 'Go'],
    description: [
      "Tableau de bord affichant des flux de métriques en temps réel via WebSocket, avec graphiques interactifs et alertes configurables.",
    ],
    highlights: ['Mise à jour en temps réel', 'Graphiques interactifs', 'Alerting configurable'],
    links: { github: '#', demo: '#' },
  },
  {
    id: 'pipeline',
    title: 'Pipeline de données',
    subtitle: 'ETL orchestré et monitoré',
    year: 2024,
    status: 'Terminé',
    domains: ['data', 'sys'],
    stack: ['Python', 'SQL', 'Airflow', 'Docker'],
    description: [
      "Collecte, nettoyage et agrégation de données issues de plusieurs sources, orchestrées par Airflow avec reprise sur erreur.",
    ],
    highlights: ['DAGs idempotents', 'Contrôles qualité des données', 'Monitoring des exécutions'],
    links: { github: '#' },
  },
  {
    id: 'engine',
    title: 'Moteur de rendu 2D',
    subtitle: 'Moteur graphique écrit en C++',
    year: 2024,
    status: 'Terminé',
    domains: ['sys'],
    stack: ['C++', 'OpenGL', 'CMake'],
    description: [
      "Moteur de rendu 2D minimaliste : boucle de jeu, gestion des sprites par lots, système d'entités et physique simple.",
    ],
    highlights: ['Rendu par lots (batching)', 'Architecture ECS', 'Shaders GLSL'],
    links: { github: '#' },
  },
];
