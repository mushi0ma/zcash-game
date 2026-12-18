------------------------------ MODULE Game ------------------------------
EXTENDS Naturals

VARIABLES phase, misses, hide, key, account, cash, access, replies, preview, advance
vars == <<phase, misses, hide, key, account, cash, access, replies, preview, advance>>
Hunts == {"hunt:target1", "hunt:target2"}
Trial == {"defense", "court", "end"}
Given == {"full", "incoming"}
Hidden == {"together", "separate"}
Init ==
    /\ phase = "prologue" /\ preview = 2 /\ advance = 1 /\ misses = 0 /\ replies = 0
    /\ hide = "-" /\ key = "-" /\ account = "-" /\ cash = "-" /\ access = "-"

Go(p,q) == /\ phase = p /\ phase' = q
           /\ UNCHANGED <<misses, hide, key, account, cash, access, replies>>
Start == Go("prologue", "hunt:target1")
Investigate == /\ phase \in Hunts /\ UNCHANGED vars
ResolveHunt(ok) ==
    /\ phase \in Hunts
    /\ LET leave == ok \/ misses = 2
           dest == IF phase = "hunt:target1" THEN "hunt:target2" ELSE "receive"
       IN /\ phase' = IF leave THEN dest ELSE phase
          /\ misses' = IF leave THEN 0 ELSE misses + 1
    /\ UNCHANGED <<hide, key, account, cash, access, replies>>
Correct == ResolveHunt(TRUE)
Wrong == ResolveHunt(FALSE)
Receive == Go("receive", "hunt:target3")
Third == Go("hunt:target3", "dest")
Destination == Go("dest", "hide")
Route ==
    /\ phase = "hide" /\ hide' \in Hidden \cup {"public"} /\ phase' = "key"
    /\ UNCHANGED <<misses, key, account, cash, access, replies>>
GiveKey ==
    /\ phase = "key" /\ key' \in Given \cup {"refuse"}
    /\ phase' = IF hide = "public" THEN "defense"
                ELSE IF key' = "full" THEN "account" ELSE "cash"
    /\ access' = IF hide = "public" /\ key' # "refuse" THEN key' ELSE "-"
    /\ UNCHANGED <<misses, hide, account, cash, replies>>
ChooseAccount ==
    /\ phase = "account" /\ account' \in {"stay","move"} /\ phase' = "cash"
    /\ UNCHANGED <<misses, hide, key, cash, access, replies>>
CashOut ==
    /\ phase = "cash" /\ cash' \in {"now","later"} /\ phase' = "defense"
    /\ access' = IF key = "refuse" THEN "-" ELSE key
    /\ UNCHANGED <<misses, hide, key, account, replies>>
Reply ==
    /\ phase = "defense" /\ phase' = "court" /\ replies' = replies + 1
    /\ UNCHANGED <<misses, hide, key, account, cash, access>>
Verdict == Go("court", "end")
Done == /\ phase = "end" /\ UNCHANGED vars
Play == /\ (Start \/ Investigate \/ Correct \/ Wrong \/ Receive \/ Third
            \/ Destination \/ Route \/ GiveKey \/ ChooseAccount \/ CashOut
            \/ Reply \/ Verdict \/ Done)
        /\ preview' = IF phase = "prologue" THEN 0 ELSE preview
        /\ advance' = IF phase' \in {"prologue", "hunt:target3", "court"} THEN 1 ELSE 0
\* Поручение меняет фазу так же, как успех. Переписку и показания сверяет replay.
Delegate == ResolveHunt(TRUE) /\ UNCHANGED <<preview, advance>>
Next == Play \/ Delegate
DelegateGate == (phase \in Hunts) <=> ENABLED Delegate
Spec == Init /\ [][Next]_vars /\ WF_vars(Next)

Attempts == /\ misses \in 0..2 /\ (phase \notin Hunts => misses = 0)
AccountGate == (phase = "account" \/ account # "-") => (hide \in Hidden /\ key = "full")
CashGate == (phase = "cash" \/ cash # "-") => hide \in Hidden
TrialReady == phase \in Trial =>
    /\ key \in Given \cup {"refuse"}
    /\ hide \in Hidden \cup {"public"}
    /\ (cash # "-") = (hide \in Hidden)
    /\ (account # "-") = (hide \in Hidden /\ key = "full")
DisclosureGate == access = (IF phase \in Trial /\ key \in Given THEN key ELSE "-")
PreviewGate == /\ preview = (IF phase = "prologue" THEN 2 ELSE 0)
               /\ (preview > 0 => (access = "-" /\ key = "-" /\ replies = 0))
ContinueGate == (advance = 1) <=> ENABLED (Next /\ (Start \/ Third \/ Verdict))
OneReply == replies = (IF phase \in {"court", "end"} THEN 1 ELSE 0)
EventuallyEnd == <>(phase = "end")
=============================================================================
