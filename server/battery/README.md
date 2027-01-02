# PC Battery

La batterie de ton PC Windows dans le widget Batteries de l'iPhone. Le PC l'écrit dans un Gist GitHub, le tweak **PC Battery** la lit : ça
marche partout, sans être sur le même Wi-Fi.

## Le PC

Il faut Python, rien d'autre. Dans PowerShell, sans droits administrateur :

```powershell
mkdir $HOME\PCBattery -Force | Out-Null; cd $HOME\PCBattery
irm https://raw.githubusercontent.com/n-gd/GD/main/server/battery/battery.pyw -OutFile battery.pyw
python battery.pyw
```

Une page GitHub s'ouvre pour créer un jeton qui ne donne accès qu'à tes Gists. Colle-le dans la fenêtre : le script crée un Gist secret, te
donne son **adresse**, et démarre ensuite tout seul à chaque ouverture de session. Relance la même commande pour le mettre à jour, l'adresse ne change pas.

Il envoie quand le niveau ou la charge change, au plus une fois par minute pour le niveau, et sinon toutes les 30 minutes pour dire que le PC est allumé.

- **Retirer** : `python battery.pyw --remove`
- **Journal** : `battery.log`, dans le même dossier
- **Jeton** : dans `config.json`, en clair, à garder pour toi. Si tu lui as mis une date de fin, relance la commande quand il expire.
- **Confidentialité** : un Gist secret n'apparaît pas sur ton profil, mais toute personne qui a l'adresse peut voir le niveau.

## L'iPhone

Installe **PC Battery**, colle l'adresse dans **Address given by the PC**, puis touche Inject. GitHub garde les pages quelques minutes : le
niveau peut avoir environ 5 minutes de retard. Quand le PC est éteint ou en veille, il quitte le widget en moins d'une heure, sauf avec
**Keep the last level when the PC is off**.

### L'icône

Le réglage **Icon** propose les dessins qu'iOS a pour ce widget, et aucun n'est un ordinateur. Pour un MacBook, il faut la mini-app **PC Icons** : installe-la
comme jinsb, avec l'outil qui signe tes apps, puis n'y touche plus. Elle ne fait rien et n'a pas besoin d'être ouverte. Sans elle, le PC a l'icône d'un clavier.

Pour la fabriquer, sous Linux avec clang, lld et Pillow : `python3 app/build.py PC-Icons.ipa`.
