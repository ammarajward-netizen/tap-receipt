#!/bin/bash
R=$PWD; [ -d $R/project/src ] && R=$R/project; S=$R/src; W=$PWD/wt; mkdir -p $W/src
sed -e "s#^import { DurableObject } from 'cloudflare:workers';#class DurableObject{constructor(ctx,env){this.ctx=ctx;this.env=env}}#" \
 -e "s#import ADMIN_HTML from './admin.html';#import {readFileSync} from 'node:fs'; const ADMIN_HTML=readFileSync(new URL('./admin.html',import.meta.url),'utf8');#" \
 -e "s#import SALES_HTML from './sales.html';#const SALES_HTML=readFileSync(new URL('./sales.html',import.meta.url),'utf8');#" \
 -e "s#import BASE_CONFIG from '../config.json';#import BASE_CONFIG from '../config.json' with { type: 'json' };#" \
 -e "s#'./render.js'#'./render.mjs'#; s#'./config-util.js'#'./config-util.mjs'#; s#'./version.js'#'./version.mjs'#; s#'./dial.js'#'./dial.mjs'#; s#'./qr.js'#'./qr.mjs'#; s#'./icon.js'#'./icon.mjs'#; s#'./fonts.js'#'./fonts.mjs'#; s#'./html2canvas.js'#'./html2canvas.mjs'#" $S/index.js > $W/src/index.mjs
sed -e "s#'./config-util.js'#'./config-util.mjs'#" $S/render.js > $W/src/render.mjs
for f in config-util version qr icon fonts dial html2canvas; do cp $S/$f.js $W/src/$f.mjs; done
cp $S/admin.html $W/src/admin.html; cp $S/sales.html $W/src/sales.html; cp $( [ -f $R/config.json ] && echo $R/config.json || echo $PWD/tests/config.base.json ) $W/config.json
