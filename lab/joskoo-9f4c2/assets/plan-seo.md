# Joskoo : installation du thème et plan de référencement

## 1. Installer la couche visuelle (5 minutes, réversible)

Deux fichiers à déposer, deux lignes à ajouter dans le gabarit HTML. Rien d'autre ne change : `style.css`, `shop.js`, `hero3d.js`, le panier et le paiement restent tels quels.

```html
<!-- dans <head>, juste APRÈS css/style.css -->
<link rel="stylesheet" href="css/joskoo-pro.css">

<!-- en fin de <body>, après shop.js -->
<script src="js/joskoo-motion.js" defer></script>
```

Pour revenir en arrière, retirer ces deux lignes.

Tous les réglages (couleurs, rayons, espacement des sections) sont en tête de `joskoo-pro.css`, section 1. Changer une valeur là se répercute partout.

## 2. Ce que j'ai constaté sur le site actuel (15 décembre 2026)

Ce qui est déjà bien : HTML rendu côté serveur, `sitemap.xml`, `robots.txt`, balise canonique, Open Graph, données structurées boutique et FAQ, consentement cookies.

Ce qui freine le référencement, par ordre d'impact :

1. **Les fiches produit ne sont pas de vraies pages.** `/?produit=e35` renvoie le HTML de l'accueil : même H1 (« Roulez en lumière »), aucune description du produit dans la page, pas de données `Product`. Seuls le titre et la meta changent. Pour Google, ce sont neuf copies de l'accueil. C'est le point numéro un.
2. **Aucune donnée structurée `Product`** (prix, stock, image). Sans elle, pas d'affichage enrichi du prix dans les résultats.
3. **Images lourdes et sans dimensions** : jusqu'à 431 Ko par photo, en JPEG, sans attributs `width` et `height`. La page saute pendant le chargement et le score de vitesse baisse.
4. **three.js (environ 200 Ko compressés) est chargé sur toutes les pages**, y compris celles sans 3D.
5. **Détails** : l'e-mail des données structurées (`contact@joskoo.fr`) ne correspond pas à celui du site (`joskoo.t7@gmail.com`) ; un `preconnect` vers `cdn.shopify.com` ne sert à rien ; les délais annoncés diffèrent (2 à 4 jours sur l'accueil, 2 à 5 jours ouvrés dans les CGV) ; pas de `sameAs` vers Instagram et TikTok.

## 3. Priorité 1 : de vraies pages produit

**Adresses lisibles**, avec le mot-clé dedans :

| Aujourd'hui | Cible |
|---|---|
| `/?produit=r7` | `/produit/feux-additionnels-r7-rgb` |
| `/?produit=e35` | `/produit/feux-additionnels-e35` |
| `/?produit=logo-yamaha-rgb` | `/produit/logo-led-yamaha-rgb` |
| `/?produit=selle-tracer7` | `/produit/housse-selle-tracer-7` |

Ajouter aussi une page par catégorie : `/feux-additionnels-moto`, `/logos-led-moto`, `/housses-de-selle`.

**Côté serveur**, chaque page produit doit renvoyer dans le HTML (pas seulement en JavaScript) :

- un `<h1>` avec le nom du produit ;
- la description complète et la liste des caractéristiques ;
- les images avec un `alt` descriptif (« Feux additionnels E35 montés sur barres de protection ») ;
- un fil d'Ariane ;
- 3 ou 4 liens vers d'autres produits.

La fenêtre produit actuelle peut rester pour la navigation depuis l'accueil : il suffit que l'adresse `/produit/...` affiche la même chose en page complète.

**Redirections 301** de chaque ancienne adresse `?produit=xxx` vers la nouvelle, puis mise à jour du `sitemap.xml` et de la balise canonique.

**Titre et description**, un modèle par type de page :

```html
<!-- Accueil -->
<title>Joskoo : feux additionnels moto LED et logos LED RGB</title>
<meta name="description" content="Feux additionnels moto LED (R7 RGB, E35, R25, R20), logos LED RGB connectés Yamaha, Honda, BMW et housse de selle Tracer 7. Livraison offerte dès 100 €.">

<!-- Fiche produit -->
<title>Feux additionnels E35 pour moto, 120 € | Joskoo</title>
<meta name="description" content="Feux additionnels LED E35 : signature en Y, feu de route blanc ou jaune, clignotant intégré, 4 programmes flash. Fixation universelle. Expédié sous 48 h.">
```

## 4. Priorité 2 : données structurées

Dans le `<head>` de **chaque fiche produit**, généré depuis le catalogue :

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Product",
  "name": "Feux additionnels E35",
  "description": "Feux additionnels LED multifonctions : feu de route, clignotant et signature lumineuse en un seul bloc.",
  "image": ["https://joskoo.com/uploads/e35-1.jpg", "https://joskoo.com/uploads/e35-2.jpg"],
  "sku": "e35",
  "brand": { "@type": "Brand", "name": "Joskoo" },
  "category": "Feux additionnels moto",
  "offers": {
    "@type": "Offer",
    "url": "https://joskoo.com/produit/feux-additionnels-e35",
    "priceCurrency": "EUR",
    "price": "120.00",
    "availability": "https://schema.org/InStock",
    "itemCondition": "https://schema.org/NewCondition",
    "seller": { "@id": "https://joskoo.com/#store" },
    "shippingDetails": {
      "@type": "OfferShippingDetails",
      "shippingRate": { "@type": "MonetaryAmount", "value": "0", "currency": "EUR" },
      "shippingDestination": { "@type": "DefinedRegion", "addressCountry": "FR" },
      "deliveryTime": {
        "@type": "ShippingDeliveryTime",
        "handlingTime": { "@type": "QuantitativeValue", "minValue": 0, "maxValue": 2, "unitCode": "DAY" },
        "transitTime": { "@type": "QuantitativeValue", "minValue": 2, "maxValue": 5, "unitCode": "DAY" }
      }
    },
    "hasMerchantReturnPolicy": {
      "@type": "MerchantReturnPolicy",
      "applicableCountry": "FR",
      "returnPolicyCategory": "https://schema.org/MerchantReturnFiniteReturnWindow",
      "merchantReturnDays": 14,
      "returnMethod": "https://schema.org/ReturnByMail",
      "returnFees": "https://schema.org/ReturnFeesCustomerResponsibility"
    }
  }
}
</script>
```

Règles : `price` et `availability` viennent du catalogue (stock à 0 : `OutOfStock`) ; `shippingRate` vaut 0 si le prix atteint 100 €, sinon 4.90. Ne pas ajouter de notes ni d'avis tant qu'il n'y a pas de vrais avis clients affichés sur la page.

Ajouter aussi un `BreadcrumbList` (Accueil, catégorie, produit).

**Bloc boutique à corriger**, sur toutes les pages :

```json
{
  "@type": "OnlineStore",
  "@id": "https://joskoo.com/#store",
  "name": "Joskoo",
  "alternateName": ["JOSKOO", "Joskoo Moto", "Joskoo XR", "Josko", "Joscoo", "Joskou"],
  "url": "https://joskoo.com/",
  "logo": "https://joskoo.com/logo-512.png",
  "email": "joskoo.t7@gmail.com",
  "telephone": "+33766437396",
  "sameAs": ["https://www.instagram.com/joskoo_xr/", "https://www.tiktok.com/@joskoo.xr"],
  "areaServed": "FR",
  "currenciesAccepted": "EUR"
}
```

## 5. Être trouvé sur « joskoo », même mal écrit

Ce qui marche vraiment :

- **Google corrige seul les fautes de frappe d'une marque qu'il connaît.** Le travail consiste donc à installer la marque : Search Console (vérifier le domaine, envoyer le sitemap), fiche Google Business Profile, mêmes nom et lien sur Instagram, TikTok et partout où la boutique apparaît.
- **`alternateName`** dans les données structurées (bloc ci-dessus) déclare les variantes sans les afficher.
- **Le nom dans chaque titre de page**, ce qui est déjà le cas.
- **Noms de domaine voisins** : acheter ceux qui sont libres (joskoo.fr, variantes) et les rediriger en 301 vers joskoo.com. « Josko » seul est probablement déjà le nom d'une autre société : à vérifier avant d'y compter.
- **Des liens entrants** : forums et groupes moto (Tracer 7, GS, Africa Twin), vidéos de montage avec le lien en description.

À ne pas faire : cacher des variantes mal orthographiées dans la page ou remplir une balise `keywords`. C'est ignoré, ou pénalisé.

Pour les recherches hors marque (« feux additionnels moto », « logo led yamaha »), ce sont les pages produit et catégorie de la section 3 qui feront la différence, plus le guide transformé en vraie page (`/guide/choisir-feux-additionnels-moto`) d'au moins 600 mots.

## 6. Vitesse

- Convertir les photos en WebP, 1200 px de large au maximum, viser moins de 120 Ko. Servir une version 600 px aux cartes avec `srcset`.
- Ajouter `width` et `height` sur chaque `<img>`.
- `fetchpriority="high"` sur l'image principale d'une fiche produit, `loading="lazy"` sur le reste (déjà en place sur les cartes).
- Charger three.js uniquement sur l'accueil, et seulement quand le hero est visible.
- Héberger les deux polices en local (`woff2`) avec `font-display: swap` pour éviter l'aller-retour vers Google Fonts.
- Retirer le `preconnect` vers `cdn.shopify.com`.

## 7. Garder le site évolutif

- Un produit ajouté dans le catalogue doit créer tout seul sa page, son entrée de sitemap et ses données structurées. Tout ce qui précède est écrit pour être généré depuis les champs existants (`name`, `price`, `stock`, `images`, `short`, `description`, `specs`).
- Ajouter un champ `slug` par produit (l'adresse lisible) et un champ `alt` par image.
- Les styles vivent dans deux fichiers : `style.css` (structure d'origine) et `joskoo-pro.css` (finition). Une fois le rendu validé, les deux peuvent être fusionnés.

## 8. Photos

Le plus gros écart de « professionnalisme » restant vient des photos : certaines sont sur fond blanc, d'autres prises dans un garage. Refaire les visuels principaux sur un fond sombre uni, même cadrage et même lumière pour tous les produits, changera plus le rendu que n'importe quelle ligne de CSS.
