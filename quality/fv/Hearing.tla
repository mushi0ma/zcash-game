----------------------------- MODULE Hearing -----------------------------
EXTENDS Naturals

\* Одна ревизия защиты. Два разных индекса даже у документов с одинаковым заголовком.
VARIABLES topic, pressed, exhibited, choice, replies
vars == <<topic, pressed, exhibited, choice, replies>>
documents == {"first", "second"}
Init == /\ topic = "-" /\ pressed = 0 /\ exhibited = "-"
        /\ choice = "-" /\ replies = 0

Discuss(t) == /\ ~(topic = t /\ pressed = 0 /\ exhibited = "-")
              /\ topic' = t /\ pressed' = 0 /\ exhibited' = "-"
              /\ UNCHANGED <<choice, replies>>
AskWitness == replies = 0 /\ Discuss("witness")
AskTrail == replies = 0 /\ Discuss("trail")
Back == replies = 0 /\ Discuss("-")
Press == /\ replies = 0 /\ topic # "-" /\ pressed = 0 /\ pressed' = 1
         /\ UNCHANGED <<topic, exhibited, choice, replies>>
Show(doc) == /\ topic # "-" /\ exhibited # doc /\ exhibited' = doc
             /\ UNCHANGED <<topic, pressed, choice, replies>>
ShowFirst == replies = 0 /\ Show("first")
ShowSecond == replies = 0 /\ Show("second")

Select(doc) == /\ choice # doc /\ choice' = doc
               /\ UNCHANGED <<topic, pressed, exhibited, replies>>
SelectFirst == replies = 0 /\ Select("first")
SelectSecond == replies = 0 /\ Select("second")
Silence == replies = 0 /\ Select("silence")
Confirm == /\ replies = 0 /\ choice # "-" /\ replies' = replies + 1
           /\ UNCHANGED <<topic, pressed, exhibited, choice>>
RejectRepeat == replies = 1 /\ UNCHANGED vars

Next == AskWitness \/ AskTrail \/ Back \/ Press \/ ShowFirst \/ ShowSecond
        \/ SelectFirst \/ SelectSecond \/ Silence \/ Confirm \/ RejectRepeat
Spec == Init /\ [][Next]_vars

TypeOK == /\ topic \in {"-", "witness", "trail"} /\ pressed \in 0..1
          /\ exhibited \in documents \cup {"-"} /\ choice \in documents \cup {"-", "silence"}
Discussion == /\ topic = "-" => (pressed = 0 /\ exhibited = "-")
              /\ (replies = 0 /\ topic # "-") => (ENABLED Back /\ (pressed = 1 \/ ENABLED Press))
OneReply == /\ replies \in 0..1 /\ (replies = 1 => choice # "-")
            /\ (ENABLED Confirm <=> (replies = 0 /\ choice # "-"))
\* Выход через молчание занимает не более двух действий. Чтение можно повторять без конца.
Remaining == IF replies = 1 THEN 0 ELSE IF choice = "silence" THEN 1 ELSE 2
ExitReachable == Remaining = 0 \/ ENABLED ((Silence \/ Confirm) /\ Remaining' < Remaining /\ choice' = "silence")
NoRewrite == [][(replies = 1 => UNCHANGED vars)
                 /\ (replies' # replies => (choice # "-" /\ UNCHANGED <<topic, pressed, exhibited, choice>>))]_vars
===========================================================================
