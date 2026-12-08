/* ==========================================================================
   CONFIGURATION DU PORTFOLIO
   --------------------------------------------------------------------------
   Tout ce qui est personnel se règle ici : nom, liens, CV, endpoint du LLM.
   Les projets se trouvent dans js/projects.js.
   ========================================================================== */

export const PROFILE = {
  firstName: 'Votre',
  lastName: 'Nom',
  // Les rôles défilent dans le hero.
  roles: ['Développeur Full-Stack', 'Ingénieur IA', 'Architecte Backend', 'Créateur de systèmes'],
  tagline:
    "Je conçois des systèmes qui apprennent, des API qui tiennent la charge et des interfaces qui donnent envie de cliquer.",
  location: 'France',
  availability: 'Disponible pour de nouveaux projets',
  email: 'contact@exemple.fr',
  links: {
    github: 'https://github.com/',
    linkedin: 'https://www.linkedin.com/',
  },
  // Faits affichés à côté du CV.
  facts: [
    { label: 'Formation', value: 'Master Informatique' },
    { label: 'Localisation', value: 'France · Remote' },
    { label: 'Langues', value: 'Français · Anglais' },
  ],
  yearsOfExperience: 3,
};

export const CV = {
  // Déposez votre fichier ici : frontend/assets/cv/CV.pdf
  url: 'assets/cv/CV.pdf',
  fileName: 'CV.pdf',
  summary:
    "Tout mon parcours tient sur cette page : formations, expériences, compétences. Consultez-le ici, ouvrez-le en plein écran ou téléchargez-le.",
};

export const CHAT = {
  // Endpoint POST appelé par la fenêtre LLM.
  // Corps envoyé : { message: string, messages: [{ role, content }, ...] }
  // Réponses acceptées : text/event-stream (SSE, format OpenAI/OpenRouter ou texte brut),
  // flux texte brut, ou JSON ({ reply | response | content | message | choices[0].message.content }).
  endpoint: '/api/chat',
  assistantName: 'Assistant IA',
  assistantSubtitle: 'Connaît mon parcours et mes projets',
  greeting:
    "Bonjour ! Je suis l'assistant de ce portfolio. Posez-moi vos questions sur mon parcours, mes compétences ou un projet en particulier.",
  suggestions: [
    'Quelles sont tes compétences principales ?',
    'Parle-moi de ton projet le plus ambitieux',
    'Quel est ton parcours ?',
    'Comment te contacter ?',
  ],
  // Mode démo (réponses simulées, sans backend) : true, ou ajoutez ?demo à l'URL.
  demo: false,
};
