// Names and defaults for the scene features a theme can use. Shared by the checker and the renderers.

export const FLOOR_VARIANTS = ['floor', 'carpet', 'carpet2', 'tile', 'grass', 'dirt', 'asphalt', 'metal'];
export const SHAPES = ['box', 'cylinder', 'cone', 'pyramid', 'prism', 'sphere', 'dome'];
export const BACKDROPS = ['space', 'terrain', 'sky'];
export const SCATTERS = ['trees', 'rocks', 'none'];
export const STRUCTURES = ['tube', 'tent'];
export const OUTFITS = ['casual', 'astronaut', 'military', 'courier', 'factory'];
export const HEADGEAR = ['none', 'cap', 'beret', 'helmet', 'hardhat', 'moto', 'space'];

// Used when a theme does not name the key itself.
export const PALETTE_DEFAULTS = {
  grass: '#5d8a46', grassDot: '#74a356',
  dirt: '#8a6b47', dirtDot: '#a3835c',
  asphalt: '#44474d', asphaltLine: '#585c63',
  metal: '#7b8794', metalLine: '#5a6573',
  hull: '#c9d1dc', hullTrim: '#7d8a9c',
  canvas: '#7a7f52', canvasTrim: '#4d5233',
};

export const BACKDROP_DEFAULTS = {
  space: { color: '#05060f', planet: true, ocean: '#1d5fa8', land: '#3f8f52' },
  terrain: { color: '#566f3c', color2: '#6a8349', sky: '#9cc3e6', scatter: 'trees' },
  sky: { color: '#5b9bd8', color2: '#cfe6f7' },
};
