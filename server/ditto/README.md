# Ditto ↔ iPhone

Deux méthodes, qui se complètent :

| | Raccourcis | Tweak jinsb « DittoLink » |
|---|---|---|
| PC → iPhone | oui, bouton Action ou toucher le dos | oui, une liste qui s'ouvre avec un bouton |
| iPhone → PC | oui, à la demande | oui, **automatique à chaque copie** |
| Prérequis | aucun | iOS 27.0 à 27.2.1 et jinsb installé |
| Risque | aucun | jinsb exploite une faille du noyau iOS : plantages et redémarrages de SpringBoard possibles |

Commence par les raccourcis. Le tweak n'apporte qu'une chose en plus : l'envoi automatique.

## 1. Le PC

```powershell
pip install -r requirements.txt
```

```powershell
python ditto_server.py
```

Lance ces commandes dans ce dossier, `server/ditto`. Au premier lancement, le serveur crée `token.txt` (à garder pour toi) et affiche le **jeton** et l'**adresse** (`http://NOM-DU-PC.local:2243`).
Si `.local` ne répond pas depuis l'iPhone, utilise l'adresse IP du PC.

Pour qu'il **démarre tout seul** à chaque ouverture de ta session Windows, avec une icône près de l'horloge, et se relance s'il plante :

```powershell
powershell -ExecutionPolicy Bypass -File demarrage.ps1
```

L'icône est verte quand le serveur marche, bleue quand quelque chose vient d'arriver, orange au démarrage et grise à l'arrêt. Un clic ouvre
les statistiques, un clic droit le menu : fichiers reçus, journal, redémarrer, quitter. Les statistiques (`stats.json`) ne contiennent que des
compteurs par jour et la date du dernier envoi, jamais ce que tu copies. Windows range souvent l'icône derrière la flèche **^** : fais-la
glisser sur la barre des tâches pour la garder visible.

Ajoute `-Retirer` à la fin pour tout enlever. Le jeton est dans `token.txt`, le journal dans `ditto.log`. N'en fais pas un service Windows
(NSSM) : un service a son propre presse-papiers, et rien n'arriverait dans Ditto.

Si l'iPhone ne joint pas le PC, ouvre le port, dans un PowerShell **administrateur** (réseau Wi-Fi en profil « Privé ») :

```powershell
New-NetFirewallRule -DisplayName "Ditto iPhone" -Direction Inbound -Protocol TCP -LocalPort 2243 -Profile Private -Action Allow
```

Le trafic est en HTTP, donc lisible par quelqu'un qui écoute le réseau : reste sur un Wi-Fi de confiance. Hors de chez
toi, passe par un VPN comme Tailscale au lieu d'ouvrir le port sur ta box.

### Hors de chez toi, avec Tailscale

1. Installe Tailscale sur le PC et sur l'iPhone, avec le même compte.
2. Dans l'app Tailscale de l'iPhone, touche ton PC et copie son adresse, `100.x.y.z`. Colle-la dans les réglages de DittoLink, **Away from home**.
3. Dans **Home Wi-Fi**, écris le nom de ton Wi-Fi comme dans l'app Réglages. S'il y en a plusieurs, sépare-les par des virgules.

Ailleurs, chaque copie affiche une flèche sur l'heure pendant 6 secondes. Si tu la touches, DittoLink connecte Tailscale, envoie, puis le coupe.
Sinon rien ne part. Si Tailscale était déjà connecté, il le reste.

Tes règles **VPN On Demand** sont mises de côté pendant l'envoi, puis remises comme elles étaient. Si iOS le refuse (le log le dit),
crée dans Raccourcis un raccourci nommé `Tailscale On` avec l'action VPN d'iOS, se connecter à Tailscale, et un autre, `Tailscale Off`, pour le couper.

Si le PC ne répond pas par Tailscale, ouvre le port pour Tailscale seulement, dans un PowerShell **administrateur** :

```powershell
New-NetFirewallRule -DisplayName "Ditto Tailscale" -Direction Inbound -Protocol TCP -LocalPort 2243 -RemoteAddress 100.64.0.0/10 -Action Allow
```

## 2. Raccourcis

Dans chaque action « Obtenir le contenu de l'URL », déplie les options et ajoute l'en-tête :

    Authorization : Bearer TON_JETON

**Tes raccourcis actuels continuent de marcher une fois cet en-tête ajouté** : les adresses et les réponses n'ont pas changé.

### « Depuis le PC » (PC → iPhone)

1. **Obtenir le contenu de l'URL** : `http://NOM-DU-PC.local:2243/ditto/latest`, méthode GET
2. **Obtenir la valeur du dictionnaire** : clé `type`, puis **Définir la variable** `Type`
3. **Obtenir la valeur du dictionnaire** : clé `content`, dans *Contenu de l'URL*
4. **Si** `Type` est `text` : **Copier dans le presse-papiers** la valeur
5. **Sinon** : **Encodage base64**, réglé sur *Décoder*, puis
   - **Si** `Type` est `image` : **Copier dans le presse-papiers**
   - **Sinon** : clé `filename` du *Contenu de l'URL*, **Définir le nom** du fichier décodé avec cette valeur, **Enregistrer le fichier**

Pour le lancer : Réglages > Bouton Action > Raccourci, ou Réglages > Accessibilité > Toucher > Toucher le dos de l'appareil.

### « Historique du PC » (choisir parmi les derniers éléments copiés)

1. **Obtenir le contenu de l'URL** : `http://NOM-DU-PC.local:2243/ditto/history?limit=20`, méthode GET (10 éléments sans `limit`, 50 au plus)
2. **Définir le nom** : *Contenu de l'URL*, nommé `historique.vcf`
3. **Obtenir les contacts de l'entrée** : chaque élément copié arrive comme une fiche, avec son titre et une vignette
4. **Choisir dans la liste**
5. **Obtenir les détails des contacts** : *Notes* de l'*Élément choisi*. C'est le numéro de l'élément
6. **Obtenir le contenu de l'URL** : `http://NOM-DU-PC.local:2243/ditto/item/` suivi de *Notes*, méthode GET
7. La suite est celle de « Depuis le PC », à partir de l'étape 2

L'en-tête `Authorization` va dans les **deux** actions « Obtenir le contenu de l'URL ».

### « Texte vers le PC »

1. **Obtenir le presse-papiers**
2. **Obtenir le contenu de l'URL** : `http://NOM-DU-PC.local:2243/ditto`, méthode POST, corps JSON
   - `type` : `text`
   - `content` : *Presse-papiers*

### « Partager vers le PC » (photos, vidéos et fichiers, même lourds)

Dans les détails du raccourci, active « Afficher dans la feuille de partage » et accepte *Images*, *Médias* et *Fichiers*.

1. **Répéter avec chaque élément** de l'*Entrée du raccourci*
2. **Encodage URL** : *Encoder* le texte `Nom.Extension`, fait de *Élément répété* (détail *Nom*), un point, *Élément répété* (détail *Extension de fichier*)
3. **Obtenir le contenu de l'URL** : `http://NOM-DU-PC.local:2243/ditto/file`, méthode POST
   - en-têtes : `Authorization` comme plus haut, et `X-Filename` : *Texte encodé en URL*
   - corps de la requête : **Fichier**, *Élément répété*

Ensuite : sélectionne un ou plusieurs fichiers, **Partager**, « Partager vers le PC ». Tout arrive dans `C:\DittoDrops`, jusqu'à 1 Go par
fichier, et le dernier est prêt à coller. Les photos HEIC arrivent comme fichiers. Pour les coller comme images : `pip install pillow-heif`.

## 3. Tweak jinsb

[jinsb](https://github.com/34306/jinsb) injecte des scripts JavaScript dans SpringBoard. DittoLink surveille le
presse-papiers et envoie chaque nouvelle copie au serveur, ce que Raccourcis ne sait pas faire.

1. Dans jinsb > Sources, ouvre ou ajoute `https://raw.githubusercontent.com/n-gd/GD/source`, puis installe **DittoLink**.
2. Dans ses réglages, remplis **Address of the PC** (`http://NOM-DU-PC.local:2243`) et **Token** (ton jeton).
3. Touche **Inject**, puis copie un texte. L'onglet Log doit afficher `text sent`.

| Ce que tu copies | Envoi |
|---|---|
| Texte, lien, numéro de téléphone | à chaque copie |
| Image | à chaque copie si tu actives « Send images too » |
| Fichier, vidéo, contact | à chaque copie si tu actives « Send files too » |

**Annuler un envoi** trop long : refais *Send to PC* pendant qu'il est en cours : une croix s'affiche.

**Envoyer à la main** ce qui est copié, quel que soit son type : dans **Boutons**, donne à un bouton l'action *Send to PC*. L'iPhone
vibre quand c'est arrivé, et autrement en cas d'échec. Limite : 50 Mo et un seul élément. Pour plus, utilise « Partager vers le PC ».

**La liste du PC** : dans **Boutons**, donne à un bouton l'action *PC Clipboard*. Une feuille s'ouvre avec les derniers éléments de Ditto : touche-en un
et il est copié sur l'iPhone, prêt à coller. Tire la feuille vers le bas ou appuie de nouveau sur le bouton pour la fermer. Elle ne s'ouvre pas quand l'iPhone
est verrouillé. Hors de chez toi, elle passe par Tailscale, connecté tant qu'elle est ouverte. Il faut un `ditto_server.py` à jour sur le PC.

Pour mettre à jour un serveur installé avec `demarrage.ps1` :

```powershell
$d = (Get-ScheduledTask 'Serveur Ditto iPhone').Actions[0].WorkingDirectory
Copy-Item "$d\ditto_server.py" "$d\ditto_server.old.py" -Force
irm https://raw.githubusercontent.com/n-gd/GD/main/server/ditto/ditto_server.py -OutFile "$d\ditto_server.py"
Stop-ScheduledTask 'Serveur Ditto iPhone'; Start-Sleep 2; Start-ScheduledTask 'Serveur Ditto iPhone'
```

**L'indicateur** apparaît par-dessus tout, même une vidéo en plein écran, seulement pendant un envoi : bleu qui pulse pendant l'envoi, bleu avec une
coche à l'arrivée, rouge avec un triangle en cas d'échec. Le réglage « Indicator » choisit sa forme, et la montre dès que tu en changes :

| Réglage | Forme |
|---|---|
| Behind the clock | pastille derrière l'heure |
| Dot | petit point à côté de l'heure |
| Symbol | flèche, coche ou triangle à côté de l'heure |
| Dynamic Island | contour de la Dynamic Island, qui suit sa taille avec la musique |
| Off | rien |

Hors de chez toi, chaque copie échoue : seul le premier échec vibre. Coupe l'envoi si le rouge te gêne.

Pour couper ou remettre l'envoi sans ouvrir jinsb : dans Raccourcis, l'action **Change Tweak Setting** (jinsb 2.5 ou plus)
avec le réglage « Send each copy ». Et **Boutons** peut lancer « Depuis le PC » avec un bouton : action *Shortcut 1*.

À savoir :

- L'envoi de texte marche sur un iPhone. En cas d'échec, le Log dit pourquoi.
- iOS peut refuser le HTTP depuis SpringBoard : le Log affiche alors `not sent` avec un message « App Transport Security ».
- iOS demande « Autoriser le collage » à chaque copie. Le réglage « Allow the paste without asking », activé au départ, répond à ta place, pour DittoLink seulement.
  Si ClipLog est activé aussi, il a son propre réglage : « When iOS asks to allow the paste ».
- Tout ce que tu copies part vers le PC, sauf ce qu'un gestionnaire de mots de passe marque comme confidentiel. Tous ne le font pas.
- Après un respring, il faut refaire Inject.

## Tests

```powershell
python -m unittest -v
```
