/** ESLint rules that keep src/sim free of clocks, randomness and view code. */
export const simRestrictionRules = {
  'no-restricted-globals': [
    'error',
    {
      name: 'Date',
      message: 'Date is nondeterministic and is banned in the sim.',
    },
    {
      name: 'performance',
      message: 'performance is nondeterministic and is banned in the sim.',
    },
    {
      name: 'setTimeout',
      message: 'Timers are banned in the sim.',
    },
    {
      name: 'setInterval',
      message: 'Timers are banned in the sim.',
    },
    {
      name: 'requestAnimationFrame',
      message: 'requestAnimationFrame is banned in the sim.',
    },
    {
      name: 'crypto',
      message: 'crypto is banned in the sim. Use the seeded RNG.',
    },
  ],
  'no-restricted-properties': [
    'error',
    {
      object: 'Math',
      property: 'random',
      message: 'Math.random is banned in the sim. Use the seeded RNG.',
    },
    {
      object: 'Date',
      property: 'now',
      message: 'Date.now is banned in the sim.',
    },
    {
      object: 'performance',
      property: 'now',
      message: 'performance.now is banned in the sim.',
    },
    {
      object: 'crypto',
      property: 'getRandomValues',
      message: 'crypto.getRandomValues is banned in the sim.',
    },
  ],
  'no-restricted-syntax': [
    'error',
    {
      selector: "CallExpression[callee.name='setTimeout']",
      message: 'setTimeout is banned in the sim.',
    },
    {
      selector: "CallExpression[callee.name='setInterval']",
      message: 'setInterval is banned in the sim.',
    },
    {
      selector: "CallExpression[callee.name='requestAnimationFrame']",
      message: 'requestAnimationFrame is banned in the sim.',
    },
    {
      selector: "NewExpression[callee.name='Date']",
      message: 'Date is banned in the sim.',
    },
    {
      selector: 'ImportExpression',
      message: 'Dynamic import() is banned in the sim.',
    },
    {
      selector: "ImportDeclaration[source.value='pixi.js']",
      message: 'pixi.js is banned in the sim.',
    },
  ],
  'no-restricted-imports': [
    'error',
    {
      paths: [
        {
          name: 'pixi.js',
          message: 'pixi.js is banned in the sim.',
        },
      ],
      patterns: [
        {
          group: ['pixi.js', 'pixi.js/*'],
          message: 'pixi.js is banned in the sim.',
        },
        {
          group: ['**/render', '**/render/*', '**/render/**'],
          message: 'The sim cannot import the renderer.',
        },
        {
          group: ['**/input', '**/input/*', '**/input/**'],
          message: 'The sim cannot import the input layer.',
        },
      ],
    },
  ],
};
