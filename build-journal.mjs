// Read only scopes owned by the current player. The vanilla coup event may
// lose its saved event scopes, so use the JE's country variable if present.
function coup(){
  const key='je_ip4_coup'
  const status=value=>'debug_log = "VLE1;D;'+key+';leaderStatus;'+value+';!"'
  return `
    je:je_ip4_coup ?= {
      save_temporary_scope_value_as = { name = vle_progress value = "scripted_bar_progress(je_ip4_coup_progress_bar)" }
      debug_log = "VLE1;D;je_ip4_coup;progress;[SCOPE.GetValue('vle_progress')|3];!"
    }
    if = {
      limit = { exists = var:coup_loc_char_var }
      var:coup_loc_char_var = {
        save_temporary_scope_as = vle_coup_leader
        debug_log = "VLE1;D;je_ip4_coup;leader;[SCOPE.sCharacter('vle_coup_leader').GetFullName];!"
        if = { limit = { is_character_alive = no } ${status('dead')} }
        else_if = { limit = { is_in_exile_pool = yes } ${status('exiled')} }
        else = { ${status('alive')} }
      }
    }
    else = { ${status('unknown')} }`
}

function petition(){
  return `
    if = {
      limit = { exists = var:desired_law_var }
      var:desired_law_var = { save_temporary_scope_as = vle_desired }
      debug_log = "VLE1;D;je_government_petition;targetLaw;[SCOPE.sLaw('vle_desired').GetName];!"
    }
    every_interest_group = {
      limit = { has_variable = petitioning_ig }
      save_temporary_scope_as = vle_petitioner
      debug_log = "VLE1;D;je_government_petition;petitioner;[SCOPE.gsInterestGroup('vle_petitioner').GetName];!"
    }`
}
export function journalEffect(id,timed){
  const isPetition=id==='je_government_petition'
  const duration=isPetition?`
      if = { limit = { has_variable = asked_for_extension_var } debug_log = "VLE1;D;${id};timeoutDays;2920;!" }
      else = { debug_log = "VLE1;D;${id};timeoutDays;1825;!" }
      if = { limit = { has_variable = has_been_abandoned } debug_log = "VLE1;D;${id};abandoned;1;!" }`
    :Number.isInteger(timed)?`debug_log = "VLE1;D;${id};timeoutDays;${timed};!"`:''
  // journal_entry_age is a Clausewitz trigger, not a ScriptValue; omit invalid age readouts here
  // and read live GetTimeoutTooltip via journal_live when paused.
  const time=timed?`
    je:${id} ?= {
      ${duration}
      save_temporary_scope_as = vle_entry
      debug_log = "VLE1;D;${id};daysLeft;[SCOPE.sJournalEntry('vle_entry').GetTimeoutDaysLeft];!"
    }`:''
  return `  if = { limit = { has_journal_entry = ${id} } debug_log = "VLE1;J;${id};!"${time}${id==='je_ip4_coup'?coup():isPetition?petition():''} }`
}
