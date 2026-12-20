# Strass Go — page d'accueil « vol au-dessus de Strasbourg »

La page affiche un survol de la Grande Île calculé à l'avance, image par image, à partir du
photomaillage 3D 2022 de l'Eurométropole de Strasbourg (toutes les dalles en haute définition,
cathédrale en 4K). Le navigateur n'a plus que des images à afficher : la première image HD
apparaît tout de suite, puis le vol se charge par paquets légers, et la HD arrive autour de la
position de défilement.

- `index.html` : la page (vol + contenu d'accueil + panneau final).
- `fly.js` : lecteur du vol au défilement (fondu entre images, mémoire limitée sur mobile).
- `f/{p,l}/hd/i000.avif` : première image, portrait et paysage.
- `pk/{p,l}/{lo,hd}/*.bin` : 8 images AVIF par paquet (en-tête `SGPK`, nombre, tailles).
- `outils/` : chaîne de rendu (horizon OSM, rendu three.js hors ligne, encodage).

Données : Photomaillage 3D 2022 © Ville et Eurométropole de Strasbourg (Licence ouverte),
bâtiments et sol au loin © contributeurs OpenStreetMap (ODbL).
