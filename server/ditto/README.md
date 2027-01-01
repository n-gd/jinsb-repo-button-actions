# Ditto ↔ iPhone

Deux méthodes, qui se complètent :

| | Raccourcis | Tweak jinsb « DittoLink » |
|---|---|---|
| PC → iPhone | oui, bouton Action ou toucher le dos | non |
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

Si l'iPhone ne joint pas le PC, ouvre le port, dans un PowerShell **administrateur** (réseau Wi-Fi en profil « Privé ») :

```powershell
New-NetFirewallRule -DisplayName "Ditto iPhone" -Direction Inbound -Protocol TCP -LocalPort 2243 -Profile Private -Action Allow
```

Le trafic est en HTTP, donc lisible par quelqu'un qui écoute le réseau : reste sur un Wi-Fi de confiance. Hors de chez
toi, passe par un VPN comme Tailscale au lieu d'ouvrir le port sur ta box.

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

### « Texte vers le PC »

1. **Obtenir le presse-papiers**
2. **Obtenir le contenu de l'URL** : `http://NOM-DU-PC.local:2243/ditto`, méthode POST, corps JSON
   - `type` : `text`
   - `content` : *Presse-papiers*

### « Partager vers le PC » (photos et fichiers)

Dans les détails du raccourci, active « Afficher dans la feuille de partage » et accepte *Images* et *Fichiers*.

1. **Encodage base64** : *Encoder* l'*Entrée du raccourci*, sauts de ligne *Aucun*
2. **Obtenir le contenu de l'URL** : même adresse, méthode POST, corps JSON
   - `type` : `image` (pour tout : ce qui n'est pas une image est copié comme fichier)
   - `content` : *Encodé en base64*
   - `filename` : *Entrée du raccourci* (détail *Nom*), un point, *Entrée du raccourci* (détail *Extension de fichier*)

Les photos HEIC arrivent comme fichiers. Pour les coller comme images : `pip install pillow-heif`.

## 3. Tweak jinsb

[jinsb](https://github.com/34306/jinsb) injecte des scripts JavaScript dans SpringBoard. DittoLink surveille le
presse-papiers et envoie chaque nouvelle copie au serveur, ce que Raccourcis ne sait pas faire.

1. Dans jinsb > Sources, ouvre ou ajoute `https://raw.githubusercontent.com/n-gd/jinsb-repo-button-actions/source`, puis installe **DittoLink**.
2. Dans ses réglages, remplis **Address of the PC** (`http://NOM-DU-PC.local:2243`) et **Token** (ton jeton).
3. Touche **Inject**, puis copie un texte. L'onglet Log doit afficher `text sent`.

Pour couper ou remettre l'envoi sans ouvrir jinsb : dans Raccourcis, l'action **Change Tweak Setting** (jinsb 2.5 ou plus)
avec le réglage « Send each copy ». Et **Triggr Lite** peut lancer « Depuis le PC » avec un bouton : action *Run Shortcut*.

À savoir :

- L'envoi de texte marche sur un iPhone. En cas d'échec, le Log dit pourquoi.
- iOS peut refuser le HTTP depuis SpringBoard : le Log affiche alors `not sent` avec un message « App Transport Security ».
- iOS demande « Autoriser le collage » à chaque copie. Le réglage « Allow the paste without asking », activé au départ, répond à ta place, pour DittoLink seulement.
  Si ClipLog est activé aussi, il a son propre réglage : « When iOS asks to allow the paste ».
- Tout ce que tu copies part vers le PC, sauf ce qu'un gestionnaire de mots de passe marque comme confidentiel. Tous ne le font pas.
- Les images sont désactivées au départ. Après un respring, il faut refaire Inject.

## Tests

```powershell
python -m unittest -v
```
