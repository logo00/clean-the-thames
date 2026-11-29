// Birdwatching: the birds you can spot from the foreshore, for the cards and the cabinet.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { birdModel } from './wildlife.js';

/** Bake a bird's model (several meshes) into one geometry for its card picture. */
function flat(species) {
  const root = birdModel(species);
  root.updateMatrixWorld(true);
  const parts = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    parts.push(g);
  });
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  return g;
}

export const BIRDS = [
  { id: 'black-headed-gull', name: 'Black-headed gull', latin: 'Chroicocephalus ridibundus',
    text: 'The commonest gull on the London Thames: small and buoyant, with a red bill and legs. Despite the name the summer hood is chocolate brown, and in winter it shrinks to a dark smudge behind the eye. Most winter visitors come from the Baltic and eastern Europe.' },
  { id: 'herring-gull', name: 'Herring gull', latin: 'Larus argentatus',
    text: 'The big, loud “seagull” of the seaside: pale grey back, black wingtips with white spots, pink legs, and a yellow bill with a red spot that chicks peck to ask for food. Its numbers have fallen sharply at sea, so it’s a species of conservation concern, even as it moves into cities.' },
  { id: 'feral-pigeon', name: 'Feral pigeon', latin: 'Columba livia',
    text: 'Descended from rock doves kept for food and messages, London’s pigeons nest on ledges that remind them of sea cliffs. Look for the green and purple sheen on the neck.' },
  { id: 'carrion-crow', name: 'Carrion crow', latin: 'Corvus corone',
    text: 'All black from bill to toes, and very clever. Crows patrol the foreshore at low tide, turning over weed and debris for food, and have been seen dropping shellfish onto hard ground to crack them.' },
  { id: 'grey-heron', name: 'Grey heron', latin: 'Ardea cinerea',
    text: 'Stands motionless in the shallows waiting for a fish, then strikes like lightning. In flight it tucks its neck in and trails its long legs. Herons nest in colonies in tall trees, some in London’s parks.' },
  { id: 'little-egret', name: 'Little egret', latin: 'Egretta garzetta',
    text: 'A small, snow-white heron with a black bill, black legs and bright yellow feet, which it stirs in the mud to flush out prey. Almost unknown in Britain before the 1990s, it has spread north and is now an exciting sight on the tidal Thames.' },
  { id: 'cormorant', name: 'Cormorant', latin: 'Phalacrocorax carbo',
    text: 'A big black diving bird. Its feathers aren’t fully waterproof, which helps it dive, so after fishing it stands with its wings held out to dry. The cleaner Thames now has enough fish to support many of them.' },
  { id: 'mute-swan', name: 'Mute swan', latin: 'Cygnus olor',
    text: 'Unmarked mute swans on open water belong to the Crown, and every July the Swan Upping counts and checks the swans on the Thames. Not really mute: they hiss, snort, and their wings make a loud throbbing sound in flight.' },
  { id: 'mallard', name: 'Mallard', latin: 'Anas platyrhynchos',
    text: 'The familiar duck: the drake has a glossy green head, a white collar and a curly black tail feather; the duck is mottled brown, which hides her on the nest. Both flash a blue patch on the wing. Mallards dabble, tipping up to feed rather than diving.' },
  { id: 'teal', name: 'Teal', latin: 'Anas crecca',
    text: 'Britain’s smallest duck, a winter visitor from northern Europe and Russia. The drake has a chestnut head with a green eye stripe and a creamy-yellow patch under the tail. Teal are wary, and a flock springs straight up off the water when disturbed.' },
  { id: 'canada-goose', name: 'Canada goose', latin: 'Branta canadensis',
    text: 'A big goose with a black neck and a white chin-strap, brought from North America to ornament country estates in the 1600s. Now there are tens of thousands in Britain, grazing grass and honking noisily as they fly over.' },
  { id: 'egyptian-goose', name: 'Egyptian goose', latin: 'Alopochen aegyptiaca',
    text: 'Not really a goose but a shelduck from Africa, with chestnut eye patches and pink legs. Kept in parks since the 1700s, escapees now breed all along the Thames, sometimes nesting high up in trees or on buildings.' },
  { id: 'coot', name: 'Coot', latin: 'Fulica atra',
    text: 'A sooty black waterbird with a white bill and forehead shield, hence “bald as a coot”. Coots are quarrelsome, splashing across the water to chase rivals, and have lobed toes instead of webbed feet.' },
  { id: 'moorhen', name: 'Moorhen', latin: 'Gallinula chloropus',
    text: 'Smaller and shyer than a coot, with a red shield, a yellow-tipped bill and a white line along its flank. It flicks its white tail nervously as it swims, and can climb about in reeds on its long green toes.' },
  { id: 'tufted-duck', name: 'Tufted duck', latin: 'Aythya fuligula',
    text: 'A diving duck: the drake is black with bright white flanks, golden eyes and a droopy tuft at the back of the head. Tufties pop under for mussels and snails, including the invasive zebra mussel.' },
  { id: 'pied-wagtail', name: 'Pied wagtail', latin: 'Motacilla alba yarrellii',
    text: 'A tiny black-and-white bird that runs about the strandline, pumping its long tail up and down and dashing after flies. In winter, hundreds roost together in city trees, where it’s a degree or two warmer.' },
  { id: 'kingfisher', name: 'Kingfisher', latin: 'Alcedo atthis',
    text: 'A flash of electric blue and orange, low over the water: a rare and lucky sight on the tidal Thames. It perches still, then plunges headfirst for small fish. The cleaner river has brought kingfishers back to London.' },
  { id: 'peregrine', name: 'Peregrine falcon', latin: 'Falco peregrinus',
    text: 'The fastest animal on Earth, diving at over 300 km/h onto pigeons. Peregrines nest on tall riverside buildings, which stand in for sea cliffs, and have famously been watched hunting from the chimney of Tate Modern.' },
];
for (const b of BIRDS) { b.mat = 'soft'; b.build = () => flat(b.id); }
export const BIRD_BY_ID = Object.fromEntries(BIRDS.map((b) => [b.id, b]));
