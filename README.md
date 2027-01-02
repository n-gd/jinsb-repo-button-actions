# GD

[Français](#français) · [English](#english)

```
https://raw.githubusercontent.com/n-gd/GD/source
```

## Français

Des tweaks pour [jinsb](https://github.com/34306/jinsb), sur iOS 27. Dans jinsb, ouvre Sources et ajoute l'adresse ci-dessus. Après une installation ou une mise à jour, ferme jinsb, rouvre-le et touche Inject.

| Tweak | Ce qu'il fait |
|---|---|
| **AOD Button** | Un quatrième bouton sous la luminosité du centre de contrôle, pour l'écran toujours activé |
| **Boutons** | Choisis ce que font les boutons Action, latéral, volume et Commande de l'appareil photo, et ajoute jusqu'à 4 boutons au sélecteur d'apps |
| **Clock Center** | Centre l'heure et la date (2nd) avec la Dynamic Island |
| **DittoLink** | Envoie ce que tu copies vers [Ditto](https://github.com/sabrogden/Ditto) sur ton PC Windows, et montre ce que tu y as copié ([guide](server/ditto/README.md)) |
| **Hide Icons** | Enlève de l'écran d'accueil ce qu'iOS ne laisse pas enlever, comme les signets d'une entreprise |
| **Intruder Photo** | Prend en photo la personne qui déverrouille l'iPhone ou essaie |
| **Lyrics** | Les paroles synchronisées d'Apple Music, dans une pile de widgets, sur l'écran verrouillé et En veille |
| **Stickers** | Les stickers de Stickerboard dans un panneau au-dessus du clavier : les envoyer, les ranger en dossiers, les réordonner |
| **No Favorite Button** | Enlève l'étoile du lecteur, sur l'écran verrouillé et dans le centre de contrôle |
| **Pattern Lock** | Un schéma à dessiner à la place du code de l'iPhone |
| **PC Battery** | Ajoute la batterie de ton PC Windows au widget Batteries ([guide](server/battery/README.md)) |
| **Quiet Screenshots** | Les apps ne réagissent plus à tes captures d'écran |
| **Vibration and Location** | Des boutons du centre de contrôle pour couper ou remettre les vibrations et la localisation, à l'endroit que tu choisis |

**Boutons** reconnaît un, deux ou trois appuis, l'appui maintenu et les boutons pressés ensemble. Un bouton sans action reste géré par iOS, et l'appel d'urgence ne change pas.

- **Rules** : une autre action selon l'app ou la situation. La première règle qui convient l'emporte.
- **App switcher** : jusqu'à 4 boutons sous les cartes, avec une icône au choix.
- **Two buttons** : deux boutons pressés en même temps, comme Action + latéral.
- **Sequences** : jusqu'à trois actions à la suite avec un seul bouton.
- **Settings** : le délai entre les appuis et la durée de l'appui maintenu.

> Boutons remplace Triggr Lite. N'utilise pas les deux en même temps, car chaque appui compterait deux fois.

**DittoLink** envoie tes copies sur ton réseau sans chiffrement, sauf ce qu'un gestionnaire de mots de passe marque comme confidentiel. Une pastille sur l'heure, un point, un symbole ou le contour de la Dynamic Island montre l'envoi en cours, l'arrivée ou l'échec. Hors de chez toi, il peut passer par Tailscale ([guide](server/ditto/README.md)).

**Pattern Lock** ne change pas ton code : les points sont les touches 1 à 9, sans leurs chiffres, et rien n'est enregistré. Un point seulement traversé, comme le 5 entre deux coins, est retiré s'il est en trop. Pour le même chiffre deux fois de suite, sors du point et reviens. Il faut un code de 4 ou 6 chiffres. Tu peux choisir des faux points : ils s'affichent et réagissent comme les autres, mais ne comptent pas. **123** remet le clavier, et le premier déverrouillage après un redémarrage se fait au clavier. Le schéma n'apparaît pas sur les captures d'écran, et tu peux cacher ses points, ou ne les montrer qu'un instant.

**Intruder Photo** prend la photo juste après un code faux, un bon code ou Face ID, selon tes réglages. Il peut tenir compte de l'heure et du lieu, et envoyer aussi la photo au PC avec DittoLink. Sinon, elle reste dans Photos. Le point vert d'iOS s'allume pendant la prise.

**Stickers** travaille directement dans le dossier de l'app [Stickerboard](https://github.com/apsun/Stickerboard), qui doit être installée. L'ordre est un numéro devant le nom des fichiers. Chaque changement est fait aussi dans Fichiers > Stickerboard, pour que son bouton Import ne l'annule pas. Une copie de tout est faite avant le premier changement (dossier `Backup`), et ce que tu supprimes va dans une corbeille.

**Lyrics** ajoute sa page comme iOS ajoute ses suggestions Siri : elle arrive avec les paroles, repart après une pause, et ton écran d'accueil n'est pas modifié. Il gère les duos, les chœurs et les passages sans voix. Il faut un abonnement Apple Music et deux jetons à copier depuis music.apple.com : le réglage explique comment. Le jeton d'utilisateur est privé, ne le partage pas.

**Quiet Screenshots** laisse passer l'alerte dans Snapchat, Instagram, WhatsApp et les autres messageries, où elle est là pour la personne en face.

## English

Tweaks for [jinsb](https://github.com/34306/jinsb) on iOS 27. In jinsb, open Sources and add the address above. After installing or updating, close jinsb, open it again and tap Inject.

| Tweak | What it does |
|---|---|
| **AOD Button** | A fourth button under the brightness slider of Control Center, for Always On Display |
| **Boutons** | Choose what the Action, side and volume buttons and Camera Control do, and add up to 4 buttons to the app switcher |
| **Clock Center** | Centers the clock and its date (2nd) with the Dynamic Island |
| **DittoLink** | Sends what you copy to [Ditto](https://github.com/sabrogden/Ditto) on your Windows PC, and lists what you copied there ([guide, in French](server/ditto/README.md)) |
| **Hide Icons** | Takes icons off the Home Screen that iOS does not let you remove, like the bookmarks of a company |
| **Intruder Photo** | Takes a photo of whoever unlocks the iPhone or tries to |
| **Lyrics** | The synced lyrics of Apple Music, in a widget stack, on the Lock Screen and in StandBy |
| **Stickers** | The stickers of Stickerboard in a panel over the keyboard: send them, sort them into folders, put them in order |
| **No Favorite Button** | Removes the star from the player on the Lock Screen and in Control Center |
| **Pattern Lock** | A pattern to draw in place of the iPhone's passcode |
| **PC Battery** | Adds the battery of your Windows PC to the Batteries widget ([guide, in French](server/battery/README.md)) |
| **Quiet Screenshots** | Apps no longer react to your screenshots |
| **Vibration and Location** | Control Center buttons for vibrations and Location Services, where you want them. The round button at the top is an idea of [Location Toggle](https://github.com/JayyBG/jinsb-cooltweaks) by jxyytf |

**Boutons** tells one, two and three presses, a hold and buttons pressed together apart. A button without an action stays with iOS, and Emergency SOS is unchanged.

- **Rules**: another action in an app or a situation. The first rule that fits wins.
- **App switcher**: up to 4 buttons under the cards, each with an icon of your choice.
- **Two buttons**: two buttons pressed at the same time, such as Action + Side.
- **Sequences**: up to three actions in a row from one button.
- **Settings**: the time between presses and the time to hold.

> Boutons replaces Triggr Lite. Don't use both, or each press counts twice.

**DittoLink** sends your copies over your network without encryption, except what a password manager marks as concealed. A pill over the clock, a dot, a symbol or the outline of the Dynamic Island shows that something is being sent, has arrived or failed. Away from home it can go through Tailscale.

**Pattern Lock** leaves your passcode as it is: the points are the keys 1 to 9 without their digits, and nothing is stored. A point that is only crossed, like the 5 between two corners, is left out if it is one too many. For the same digit twice in a row, leave the point and come back. It needs a passcode of 4 or 6 digits. You can choose fake points: they look and react like the others, but do not count. **123** brings the keypad back, and the first unlock after a restart is on the keypad. The pattern is left out of screenshots, and its points can be hidden, or shown only for a moment.

**Intruder Photo** takes the photo just after a wrong code, a right one or Face ID, as you choose. It can go by the time and the place, and also send the photo to the PC with DittoLink. Otherwise it stays in Photos. iOS shows its green dot meanwhile.

**Stickers** works right in the folder of the app [Stickerboard](https://github.com/apsun/Stickerboard), which has to be installed. The order is a number in front of the file names. Every change is made in Files > Stickerboard too, so that its Import button does not undo it. Everything is copied before the first change (folder `Backup`), and what you delete goes to a trash.

**Lyrics** adds its page the way iOS adds Siri suggestions: it comes with the lyrics, leaves after a pause, and your Home Screen is not changed. It handles duets, backing voices and passages without singing. It needs an Apple Music subscription and two tokens copied from music.apple.com: its settings explain how. The user token is private, don't share it.

**Quiet Screenshots** lets the notice through in Snapchat, Instagram, WhatsApp and other messengers, where it is there for the other person.

## Code

Each folder in `tweaks/` is one tweak: `tweak.js`, `package.json` with its settings, and `icon.png`. `python3 build.py` makes the source in `public/`, `tests/*.test.js` check it against a fake SpringBoard, and `./publish.sh` does both and updates the `source` branch that phones read.

Boutons is based on Triggr Lite by [Jond_ie](https://github.com/Jond-ie/jinsb-repo), whose other tweaks are in that repository. License: [GPL-3.0](LICENSE).
