----------------------------- MODULE Hearing -----------------------------
EXTENDS Naturals

\* Одна ревизия защиты. Два разных индекса даже у документов с одинаковым заголовком.
VARIABLES topic, pressed, exhibited, choice, replies, witness, trail
vars == <<topic, pressed, exhibited, choice, replies, witness, trail>>
documents == {"first", "second"}
Init == /\ topic = "-" /\ pressed = 0 /\ exhibited = "-"
        /\ choice = "-" /\ replies = 0 /\ witness = 0 /\ trail = 0

\* В протоколе остаётся достигнутый уровень каждой темы, даже при повторном вопросе.
Record(t, level) == /\ witness' = IF t = "witness" /\ witness < level THEN level ELSE witness
                    /\ trail' = IF t = "trail" /\ trail < level THEN level ELSE trail
Discuss(t) == /\ ~(topic = t /\ pressed = 0 /\ exhibited = "-")
              /\ topic' = t /\ pressed' = 0 /\ exhibited' = "-"
              /\ Record(t, 1) /\ UNCHANGED <<choice, replies>>
AskWitness == replies = 0 /\ Discuss("witness")
AskTrail == replies = 0 /\ Discuss("trail")
Back == replies = 0 /\ Discuss("-")
Press == /\ replies = 0 /\ topic # "-" /\ pressed = 0 /\ pressed' = 1
         /\ Record(topic, 2) /\ UNCHANGED <<topic, exhibited, choice, replies>>
Show(doc) == /\ topic # "-" /\ exhibited # doc /\ exhibited' = doc
             /\ UNCHANGED <<topic, pressed, choice, replies, witness, trail>>
ShowFirst == replies = 0 /\ Show("first")
ShowSecond == replies = 0 /\ Show("second")

Select(doc) == /\ choice # doc /\ choice' = doc
               /\ UNCHANGED <<topic, pressed, exhibited, replies, witness, trail>>
SelectFirst == replies = 0 /\ Select("first")
SelectSecond == replies = 0 /\ Select("second")
Silence == replies = 0 /\ Select("silence")
Confirm == /\ replies = 0 /\ choice # "-" /\ replies' = replies + 1
           /\ UNCHANGED <<topic, pressed, exhibited, choice, witness, trail>>
RejectRepeat == replies = 1 /\ UNCHANGED vars

Next == AskWitness \/ AskTrail \/ Back \/ Press \/ ShowFirst \/ ShowSecond
        \/ SelectFirst \/ SelectSecond \/ Silence \/ Confirm \/ RejectRepeat
Spec == Init /\ [][Next]_vars

TypeOK == /\ topic \in {"-", "witness", "trail"} /\ pressed \in 0..1
          /\ exhibited \in documents \cup {"-"} /\ choice \in documents \cup {"-", "silence"}
          /\ witness \in 0..2 /\ trail \in 0..2
Discussion == /\ topic = "-" => (pressed = 0 /\ exhibited = "-")
              /\ (replies = 0 /\ topic # "-") => (ENABLED Back /\ (pressed = 1 \/ ENABLED Press))
NotesMatch == /\ topic = "witness" => witness >= pressed + 1
              /\ topic = "trail" => trail >= pressed + 1
OneReply == /\ replies \in 0..1 /\ (replies = 1 => choice # "-")
            /\ (ENABLED Confirm <=> (replies = 0 /\ choice # "-"))
\* Выход через молчание занимает не более двух действий. Чтение можно повторять без конца.
Remaining == IF replies = 1 THEN 0 ELSE IF choice = "silence" THEN 1 ELSE 2
ExitReachable == Remaining = 0 \/ ENABLED ((Silence \/ Confirm) /\ Remaining' < Remaining /\ choice' = "silence")
NoRewrite == [][(replies = 1 => UNCHANGED vars)
                 /\ (replies' # replies => (choice # "-" /\ UNCHANGED <<topic, pressed, exhibited, choice, witness, trail>>))]_vars
\* Для добавления записи требуется соответствующий вопрос или уточнение.
NotesPersist == [][/\ witness' >= witness /\ trail' >= trail
                   /\ (witness' > witness => (topic' = "witness" /\ witness' = pressed' + 1))
                   /\ (trail' > trail => (topic' = "trail" /\ trail' = pressed' + 1))]_vars
===========================================================================
