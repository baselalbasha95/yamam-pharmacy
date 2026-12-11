// The app is written with Arabic + English strings side by side: L('عربي', 'English').
// To add another language, add an entry here: a dictionary keyed by the ENGLISH text.
// Any string missing from the dictionary falls back to English.
// Example (partial French):
export const EXTRA_LANGS: Record<string, { name: string; dict: Record<string, string> }> = {
  fr: {
    name: 'Français',
    dict: {
      Home: 'Accueil', Sell: 'Vente', Medicines: 'Médicaments', Customers: 'Clients', Prescriptions: 'Ordonnances',
      Suppliers: 'Fournisseurs', Reports: 'Rapports', Assistant: 'Assistant', Settings: 'Paramètres', Save: 'Enregistrer', Cancel: 'Annuler',
    },
  },
};

export const LANG_CHOICES = [
  { code: 'ar', name: 'العربية' },
  { code: 'en', name: 'English' },
  ...Object.entries(EXTRA_LANGS).map(([code, v]) => ({ code, name: v.name })),
];
