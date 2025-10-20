#!/usr/bin/env node
import React from 'react';
import {render} from 'ink';
import meow from 'meow';
import App from './app.js';

const cli = meow(
	`
	Usage
	  $ coding-cli

	Options
		--name  Your name

	Examples
	  $ coding-cli --name=Jane
	  Hello, Jane
`,
	{
		importMeta: import.meta,
		flags: {
			key: {
				type: 'string',
			},
		},
	},
);

render(<App key={cli.flags.key} />);
