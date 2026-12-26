// SPDX-License-Identifier: AGPL-3.0-only
import {Check} from 'lucide-react';
import type {ReminderCheckProps} from './ReminderCheck';

// The native button supplies Space/Enter activation and focus handling.
export default function ReminderCheck({checked,disabled,label,onPress,accent,muted}:ReminderCheckProps){
  return <button type="button" className="xc-reminder-check" role="checkbox" aria-label={label}
    aria-checked={checked} disabled={disabled} onClick={onPress}>
    <span aria-hidden="true" style={{borderColor:checked?accent:muted,backgroundColor:checked?accent:'transparent'}}>
      {checked&&<Check size={16} strokeWidth={3}/>}
    </span>
  </button>;
}
