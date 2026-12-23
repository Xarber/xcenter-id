// SPDX-License-Identifier: AGPL-3.0-only
import {pickProfilePhoto} from './native-files';
export const pickPortrait=(size:number)=>pickProfilePhoto('library',size);
export const pickItemPhoto=()=>pickPortrait(128);
