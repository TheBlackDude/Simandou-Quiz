# -*- coding: utf-8 -*-
"""Concours en direct : sélection de 20 questions par quiz (indices 0..39 dans l'ordre des sections).
Le quiz public garde ses 40 questions ; seules les épreuves du concours utilisent cette sélection.
Critère (demande du Ministre, 27 sept. 2026) : les questions les plus directement liées à l'indépendance
de la Guinée et à son avenir (refondation, Simandou 2040, souveraineté), lisibles en quelques secondes."""

CONCOURS = {
 # Histoire : le « Non » de 1958 et les fondements de la République, les figures de l'indépendance, les jalons jusqu'à 2026.
 "histoire": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 13, 17, 18, 20, 25, 26, 33, 38, 39],
 # Bilan du CNRD : refondation et retour à l'ordre constitutionnel, souveraineté économique, capital humain.
 "cnrd": [0, 1, 3, 5, 6, 7, 9, 10, 11, 12, 13, 14, 19, 25, 27, 34, 36, 37, 38, 39],
 # Armée et Gendarmerie : des résistants à l'armée de 1958, organisation actuelle, missions au service de la Nation.
 "armee": [0, 3, 5, 6, 8, 10, 14, 15, 17, 18, 20, 22, 26, 28, 30, 34, 36, 37, 38, 39],
 # Simandou : le gisement, les partenaires et l'État, le TransGuinéen, la première exportation, Simandou 2040.
 "simandou": [0, 1, 6, 9, 10, 11, 12, 13, 15, 16, 20, 21, 25, 30, 31, 34, 35, 36, 37, 39],
 # SGG : missions, place dans l'État, réformes 2021-2026 et grands rendez-vous.
 "sgg": [0, 1, 2, 3, 5, 7, 9, 15, 16, 18, 20, 21, 22, 23, 25, 27, 30, 32, 33, 39],
}
N_CONCOURS = 20
for k, v in CONCOURS.items():
    assert len(v) == N_CONCOURS and len(set(v)) == N_CONCOURS and all(0 <= i < 40 for i in v) and v == sorted(v), k
