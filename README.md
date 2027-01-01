# PDF Taseur

Lecteur de PDF gratuit, sans publicité et hors ligne. Android d'abord, iPhone ensuite.
Capacitor 8 + PDF.js, sans framework.

## Obtenir l'APK avec GitHub

1. Créer un dépôt et y envoyer ce dossier (branche `main`).
2. Onglet **Actions** > **Android** : la compilation démarre seule.
3. Télécharger `relire-test-apk` et installer l'APK sur le téléphone.

## Compiler sur un ordinateur

Il faut Node 22, JDK 21 et Android Studio.

    npm ci
    npm run android
    npx cap open android

`npm run dev` lance l'interface dans le navigateur, `npm test` la teste dans Chrome.

## Publier sur Google Play

Créer la clé une seule fois et la conserver en lieu sûr :

    keytool -genkeypair -v -keystore relire.jks -alias relire -keyalg RSA -keysize 2048 -validity 10000

Ajouter ensuite les secrets GitHub `KEYSTORE_BASE64` (`base64 -w0 relire.jks`), `KEYSTORE_PASSWORD` et `KEY_ALIAS`.
La compilation produit alors aussi `relire-play-aab`.

Avant chaque envoi, augmenter `versionCode` dans `android/app/build.gradle`.
L'identifiant `io.github.isaacbentura.relire` ne peut plus changer après la première publication.

## Organisation

- `src/home.js` : liste, favoris
- `src/reader.js` : lecture, recherche, marque-pages, zoom
- `src/store.js` : bibliothèque enregistrée
- `src/files.js` : accès aux fichiers
- `src/annotate.js` : surligneur, stylo, texte, gomme
- `src/compose.js` : annotations incrustées, fusion, extraction (pdf-lib)
- `src/tools.js` : écrans Scanner, Fusionner, Découper
- `src/actions.js` : partager, imprimer, enregistrer
- `android/.../PdfImportPlugin.java` : sélecteur, « Ouvrir avec », partage, impression, enregistrement
- `store/` : icône et textes de la fiche Play
- `docs/` : règles de confidentialité à compléter
