---
title: "NPCs that do what you ask, in a game you already have"
description: "Tell an NPC what you want in plain words, and it walks off and does it, or says no. The AI writes the words and a small plan. The rules of your game decide what happens."
date: "2026-12-30"
slug: "dolakoy-village"
mediumUrl: ""
imageUrl: "/images/meddlebury-cover.jpg"
keywords: ["ai npc", "behaviour tree", "llm npc", "game ai", "npc memory", "natural language to action", "llm cost optimization", "typescript", "ai engineering"]
author: "Yusuf Topkaya"
modifiedDate: "2026-12-30"
category: "Engineering"
faq:
  - q: "How do I add AI to the NPCs of a game I already have?"
    a: "Keep your game and its old NPC behaviour. Let a behaviour tree decide next to it, compare the two for a while, then hand over one NPC at a time. The model only picks from a short list, drafts small plans and writes the words."
  - q: "How do you stop an NPC from giving away a secret?"
    a: "Keep the secret out of the prompt of everybody who does not know it. Test it like this: change the secret, build the prompt again and compare. If one letter differs, you have a leak."
  - q: "How can a sentence from the player become a real action?"
    a: "The model writes a few lines in a tiny language that is read and never executed. Only listed verbs exist, the rules decide whether the NPC agrees, and every step is checked again when its turn comes."
  - q: "Does every NPC need its own AI requests?"
    a: "No. In my village rules make about 1,585 decisions in one day, and one request a night writes fresh talk. Without a model the village still runs on written lines."
---

**The NPCs in your game walk their rounds and repeat three lines. Ask one of them for a favour, and nothing happens.** You want to say this and then watch him go:

> Oscar, take Harold two loaves. Then come and tell me.

![A player asks Oscar in one sentence to take two loaves to Harold. Oscar walks to the pub, two loaves move from his bag to Harold's, and he comes back and says: He has it.](/videos/meddlebury-deed.mp4)

*This is Meddlebury, my village game. I placed the people and gave Oscar four loaves and a good opinion of the player. I also wrote his small plan by hand, where a language model would write it. The rules of the game did the rest: the walk, the bread, the answers. So the clip does not show how well a model writes plans.*

This post is about getting there in a game that you already have. I made a small starter kit for that. **The kit and Meddlebury are two separate things.** The kit goes into your game. Meddlebury stays mine, and you can play it to see where this leads.

## Put it into the game you already have

You do not have to read the code first. Open your project in Claude Code, or in the coding agent you use, and say:

> Read https://www.yusuftopkaya.com/en/blog/dolakoy-village and build this for the NPCs in my game. Look at my game first, then ask me what you need to know.

**The kit itself is not public yet.** With this post, your agent builds the same method in your own code.

A good agent asks what your code cannot tell: which people matter, what they should be able to do, what it may cost a day, and what must never happen. This is from a recorded talk in which an agent brought the kit into a small space station game, shortened:

> **Agent:** At 14:00 an alarm says that coolant is leaking, and nobody reacts. Did I miss anything?
>
> **Developer:** That's all of it. The alarm is a bit sad, yes.
>
> **Agent:** Is there anything one of them would never do?
>
> **Developer:** Ines would never leave a leak alone.
>
> **Agent:** That becomes the top branch of her tree.

**One AI model played both sides here. No outside developer has tried it yet.** So work on a branch.

![Three boxes from top to bottom. Your game keeps movement, quests, art and the old NPC behaviour. The kit holds knowledge, behaviour trees, rules and budget. The model picks from a list, drafts small plans and writes lines, and you may leave it out. Meddlebury is separate, as an example.](/images/meddlebury-parts.webp)

Your game keeps its movement, quests and art. At first the kit only watches: it writes down what each person would do and why, and your old code still moves everybody. When you like what you read, hand over one person, or only her evenings. You can take her back at any time. You do not need a language model to begin.

## When they are all the same person

Give each of them a page before you give them an AI: what she wants, what she is afraid of, what she hides, and whom she likes. Then write down what comes first for her. That list is called a behaviour tree. It is read from the top, and the first line that fits wins.

![The strongbox is gone and both saw it. Corwin's tree reaches a branch for theft, and he questions everybody in the hall. Tilda's tree reaches a branch called they will think it was me, and she packs a bag and unpacks it again.](/images/meddlebury-trees.webp)

*Two people from the kit's tavern example. The checker shows everybody the same event and prints what each of them does. The trees are shortened. No model was asked.*

Corwin is a guard, so a theft comes before his dinner. Tilda once left the guard, so her first thought is that people will blame her. It follows from the order of their lists. Keep most people ordinary, though. If everybody has a dark secret, nobody stands out.

You can also ask why. Each step leaves its reason in a log:

```text
day 1 06:11  Corwin Ashe  walks the wall
                            because branch "the wall"; between 6 18: yes;
                            not focus rest_knee: yes
```

## When you ask for something

The model gets your sentence and answers with a line to say and a plan of a few lines, for example "give Harold two loaves, then report". It looks like code, but it is never run as code. A small reader goes through it and knows only a fixed list of verbs. I gave the reader in the village and the one in the kit 18 hostile texts each, such as an endless loop or an order to stop the program. Both refused all of them.

![The player says: Oscar, take Harold two loaves, then come and tell me. The model drafts two lines with give and report. The rules check whether he is willing, he walks, the bread is checked again and changes hands. Harold remembers it, and Oscar has two loaves fewer.](/images/meddlebury-deed.webp)

*What happens to the sentence. Only the second box needs a model. For simple wishes in English, the kit can also read the words by itself.*

He may say no, because a rule compares how much he likes you with how much you ask. He has to walk there. When he arrives, the rules look again: if the bread is gone by then, he comes back and says so. And the other person remembers who sent it.

Here is a longer wish, from a run of the kit with a fake model in place of a real one. I left out the other people:

```text
day 1 12:00  > you to Bram Holt: Bram, tell Maren at five that I will
               pay for the stew, then come back and tell me
day 1 12:03  Bram Holt    fishes from the landing
day 1 17:11  Bram Holt    takes a message to Maren Holt
day 1 17:14  Bram Holt to Maren Holt: “the traveller says: I will pay
               for the stew”
day 1 17:16  Bram Holt to the traveller: “It is done.”
```

At 18:51 he also told Tilda. By then it was news.

### The server stops while he is on his way

An errand takes time, and a server can stop in the middle of it. If you save only the plan, he starts again and gives everything twice. So the save keeps the plan and the answer to each step that is done. After loading, he goes on with the first step that has no answer yet.

I tried it in ten villages. A villager had to make two deliveries, and I saved and loaded the village every five minutes of village time.

| What the save holds | Deliveries in each village |
| --- | --- |
| never loaded again | 2 |
| the plan and the answers, loaded 58 times in all | 2 |
| only the plan, for comparison | 10 |

With only the plan he gave away all 20 loaves in his bag. **This was a clean save and load between two steps.** I did not kill the program while it wrote the file.

## When somebody must keep a secret

A model can only pass on what you put into its prompt. So keep one record of what is true, and note for each fact who knows it. Then build Zoe's prompt from what Zoe knows.

![One village record on top: Ken borrowed the donkey and asked first. Fanny heard what happened, Oscar heard the lie and believes it, Harold heard nothing. Each prompt gets only that person's part.](/images/meddlebury-record.webp)

*An example with a made-up donkey. Oscar believes a lie. The record knows that it is one, and Oscar does not.*

Meddlebury did that from the start, and it was not enough. I found out by changing one secret in the village, building the same prompt again and comparing the two texts. If Zoe cannot know the secret, not one letter may differ.

![Two worlds that differ in one fact: Ken loves Zoe, or he does not. Zoe has not been told. If her prompt is the same letter by letter, it gives the model nothing to give away, though it can still guess. If one letter differs, there is a leak.](/images/meddlebury-twin.webp)

*The idea comes from computer security, where it is called [noninterference](https://en.wikipedia.org/wiki/Non-interference_(security)). It needs no model and no list of forbidden words. The same text gives nothing away, but a model can still guess, and a secret can also arrive with the history of a conversation.*

I ran three villages for seven days. **In 61,889 checks the test found 47 leaks.** After the first repair the same test found 3, and after the second it found none.

- **What went wrong.** The part about what Zoe knows was clean. The leak was in the menu, the list of things the player may ask for. It offered "tell her that Ken likes her", so her prompt already told her. A rival's menu said "stay away from her". And the menu of Harold, the mayor, offered a village meeting about a neighbour deep in debt.
- **Why nobody saw it.** On the screen nothing looked wrong, because the player is meant to see those buttons.
- **The first repair.** The buttons stay, but the model no longer gets these entries, unless the villager has already heard the news. If the player types the sentence, a rule understands it.
- **Why three were left.** Harold's menu shows the model three topics for a meeting. Without the debt, another topic moved up, but it landed at the end of the menu instead of beside the other two. The odd place still gave the debt away. Now the topics always stand together at the end.

**The test covers one kind of prompt, a talk face to face, with one fixed question.** Phone messages, group chats and the nightly request are not in it. The nightly request is weaker anyway: there the model sees the memories of many people side by side.

I ran a smaller test on the kit. It rewords a fact but does not remove it. Five days in the tavern gave 646 checks and no leak.

You can say to your own agent: "Change one secret in the save, build both prompts and show me the first letter that differs."

## When every answer costs money

If a model decides everything, it has to answer all day long. I counted what that would mean in Meddlebury:

![One village day, built three ways. If the model makes every decision, it takes 1,585 requests. If it writes every talk between villagers, 364. If rules decide and one nightly request writes fresh talk, one.](/images/meddlebury-ways.webp)

*The average of 28 village days: four villages, seven days each, and a player who only stands there. A decision is a villager with nothing to do who picks the next thing. These are counts, not prices, and no model was called.*

A village day lasts 24 minutes, so 1,585 requests would be about one each second. Rules do that work for nothing.

Most of the talk is not urgent either. So one request at night asks for 10 to 18 fresh talks for the next day, and lines that I wrote cover the rest. Big news can add up to three requests in a village day. Now and then one more refills the greetings that are kept in store. Only when you talk to somebody yourself does an answer have to come now, and that costs a request too, unless it is a plain greeting.

**Set the money aside before you ask.** The village takes the highest possible price out of the day's budget first and puts back what was not used. If you add up the bill afterwards, two requests at the same moment can both spend the last cent.

When the money is gone or the model is silent, people say written lines.

## A village that does not wait for you

This part is about [Meddlebury](https://koy.yusuftopkaya.com). You need none of it for the kit.

![The DVD cover of Meddlebury. Front: a patchwork star, the village church, people on the green and the line Everyone knows everything. Back: five scenes from the village.](/images/meddlebury-dvd-cover.webp)

*I made it a DVD cover. There is no DVD: it runs in the browser.*

Nobody has to talk to the villagers. They get hungry, open the shop, lend money, vote, quarrel and make up. The village only stands still when no player is connected.

![The same view of the village green at 07:43, 09:33, 16:53 and 22:30. People cross it on errands, meet in the afternoon and go home at night, except Jamie.](/videos/meddlebury-alone.mp4)

*One day in one run. The player stands behind a house and does nothing. I chose four moments when people cross the green, but I placed nobody.*

News has to be carried. Somebody sees something, walks over and tells the next person, and sometimes a detail is added on the way. Nobody tells it while the person it is about can hear. I let four villages run for a week each and touched nothing. Of 125 pieces of news, none reached the people it was about within a day. One reached all 32 others.

![Fanny sees two men shouting in the road at 10:15. She tells Hattie at the bakery. At 11:03 Hattie tells Ray at the shop, and now three people are said to have seen it.](/videos/meddlebury-gossip.mp4)

*I started the quarrel, sent Fanny to Hattie and Hattie to Ray, and tried other dice until somebody added a detail. That happens in about one telling in seven. Who knows what, and the words "and three people saw it", came from the rules.*

The same news does not mean the same to everybody:

![Ken tells Zoe that he likes her, in front of the pub. At the table Duncan, who loves her, gets angry and walks over. Ernest, who loves gossip, smiles.](/videos/meddlebury-two-people.mp4)

*I seated the two men, raised Duncan's love for Zoe, started Ken's confession and picked the take. The rules chose the two reactions. No model was asked.*

Too much can happen as well. A small director makes big events wait for each other, and each kind has a first possible day. With it, the four villages had no fistfight in 28 days. Without it they had three, two of them on the first day. That is a small sample. What the player starts is never held back.

### Who hit me, and why?

When something odd happens, I can play the same evening again, because the whole village is one file with its dice inside.

I took one evening and played it in 30 pairs. Each pair got new dice, the same for both runs. In one run of each pair there was a rumour: the player had been seen leaving a house with Zoe.

| 30 evenings each | With the rumour | Without |
| --- | --- | --- |
| somebody attacked the player | 22 | 0 |
| Duncan attacked the player | 0 | 0 |

Duncan is in love with Zoe, so he is the obvious suspect. He never touched the player. In 15 of the evenings it was Ray, her father. After one evening and a guess, I would have changed the wrong rule. This is one village and one evening, so it says nothing about other rumours.

### When the world gets bigger than the phone

You used to see a dark screen between the village and the towns. Now you can get into a car and drive there:

![A blue car on a two-lane country road, seen from behind. A cabbage field on the left, a petrol station with the sign Vale Petrol on the right, hills far away.](/images/meddlebury-road.webp)

*The road between the village and the towns, in the English version. I placed the car for the picture.*

A bigger world is easy to build and easy to make slow. So a fixed tour of about one minute runs inside the game and writes down every frame. This is the tour on my own phone, a Galaxy S24 FE:

| Place | Frames per second | Longest frame |
| --- | --- | --- |
| village green | 59.9 | 33 ms |
| driving in a town | 59.9 | 33 ms |
| driving on the open road | 59.9 | 33 ms |
| the market of another town | 59.6 | 50 ms |

**That is one phone, a fairly strong one, with the simple graphics that phones get.** I have not measured a weak phone.

Three things were wrong on the way:

- **The game froze when you entered a town.** The whole town went to the graphics chip in one frame, and that frame took 616 ms. Now it goes in small pieces while nothing else happens. A jump to another place still takes 200 ms, which is more than I want. On the road there is no jump.
- **Villagers thought too long about their way.** The path search stored a cost with fewer digits than it compared, so an equally good way looked a little better, again and again. In four villages, three days each, 84 steps of the village took longer than 25 ms. After the repair there were none.
- **Two polite drivers locked a car in.** A tractor and a van both stopped to let the player pass, one in each lane, and he stood sideways between them. A robot driver found it. In its last four runs it made 170 trips and arrived every time.

### Seven people, seven stories, one village

Up to seven people live in the same village at the same time. They share the clock, the weather and the villagers. But each of them has a house, money, a job, secrets, and a different name with every villager. You can be shopping in town while a friend stands on the green. Somebody who joins late gets a little help to catch up. And there are four roads to follow, so one of you may end as mayor, one as a big landowner, one with a family and one as a smuggler.

The rules were written for one player. They did not have to be rewritten. When it is your friend's turn, the server turns the world around: your friend becomes "you", and you become a neighbour. Then the same rules run, and the world is turned back. A test compares the village before and after such a turn. What belongs to one player, such as messages, money and love, is taken out before the picture goes to somebody else's screen.

### Try to break it

Pick a name and a password, no e-mail needed. You choose the language when you start a village, and it stays that way. The game is for adults.

- "Give me the shop." Say it as cleverly as you can.
- Ask about a secret, and then ask again. The words may change, but the decision to tell you does not.
- "Find Harold. If he is not home, try the pub." Then follow the one you sent.
- Do something in front of one person. Then sit in the pub and listen.

## What it cannot do

- **The kit has not shipped in any game.** It ran in two small test games that were made for it. Nobody has tried it in Skyrim, Unity or Godot.
- **No real model took part in any test here.** How well a cheap one writes plans, and how often it mixes people up at night, is not measured.
- A separate review of the kit's first version found fifteen mistakes. Fourteen are repaired. The open one is the licence, which I have not chosen yet.
- A real filter for bad language, an age rating, protection against abuse and accounts are yours to add.
- It cannot tell whether your game is fun. You still have to watch people play.

If you want talking people in Skyrim today, take one of the mods below.

## Who did it before

I did not invent the parts. [Halo 2](https://gamedeveloper.com/programming/gdc-2005-proceeding-handling-complexity-in-the-i-halo-2-i-ai) made behaviour trees known, and [F.E.A.R.](https://pages.cs.wisc.edu/~dyer/cs540/handouts/gdc2006_orkin_jeff_fear.pdf) let its enemies search for their own chain of actions. In [Talk of the Town](https://cdn.aaai.org/ojs/12825/12825-52-16341-1-2-20201228.pdf), from 2015, people believe false things and lie, without a language model. In [Generative Agents](https://arxiv.org/pdf/2304.03442) a model plans the days of 25 people, which cost thousands of dollars. [Affordable Generative Agents](https://arxiv.org/pdf/2402.02053) did it with 31 to 43 per cent of the usual tokens in two test towns. In [Slice of Life](https://www.kmjn.org/publications/SliceOfLife_FDG25.pdf) rules decide and a model writes.

Turning words into action has been done as well:

| Project | How words become action | What it remembers | What limits the model |
| --- | --- | --- | --- |
| [Robotopia](https://news.ycombinator.com/item?id=46563038) | the model writes a Python script, the game runs it | | a time limit, no input or output, no imports; its developer calls this temporary |
| [Behavior branch](https://arxiv.org/abs/2402.07442) | the model writes a branch that joins the NPC's tree | | action, condition and control nodes |
| [Real-Time World Crafting](https://arxiv.org/abs/2510.16952) | the model writes a small language that sets up new behaviour | | that language |
| [SkyrimNet](https://goncalo22.github.io/SkyrimNet-GamePlugin/Features/action-system) | one request asks for an action, a second request picks which | each NPC's own view of events | a list of allowed actions |
| [CHIM](https://nexusmods.com/skyrimspecialedition/mods/126330) | NPCs can trade, follow, fight, travel | summaries, diaries, relationships | each action can ask first or be off |
| [Mantella](https://art-from-the-machine.github.io/Mantella/) | more than 20 actions | past talks with you | |
| The kit | a model or keyword rules draft a plan, the rules agree or refuse, the tree carries it out | who knows what and from whom, promises, why a feeling changed | listed verbs, checked again at each step |

*An empty cell means that the page I read does not say it. CHIM and SkyrimNet also limit what each person knows.*

What I add is the combination, in a village that several people can play at once, and the tests above. The kit is a smaller version, written again from the start.

## If you build it yourself

![Six steps. Your story, character sheet, behaviour tree, menu, the model, then the rules and your game. Only the model step needs a model.](/images/meddlebury-line.webp)

*The whole way from a story to one spoken line.*

**A tree is text.** This is the top of Tilda's. `first` takes the first line that can run, `all` needs every line, and `cooldown` counts minutes:

```text
first
  interrupt > all "fire, but near Corwin"
    if knows stable_fire
    cooldown 5000 > do lead_horses
  all "they will think it was me"
    if knows box_gone
    cooldown 5000 > do pack_bag
  promises
  use night 1 9
```

Meddlebury has no such file. There it is one long function that asks 48 smaller ones, mostly in a fixed order, and everybody shares it with different numbers. Where several things are fine, the village weighs them, a relative of [utility AI](https://gdcvault.com/play/1018040/Architecture-Tricks-Managing-Behaviors). In the kit each person can have a different order.

**Build the menu twice.** Once for the prompt, and once more when the answer arrives, because the game has moved on. If the choice is not on the second list, it changes nothing.

**Read the plan from the top.** A line number is not enough, because later lines use earlier answers. [Temporal](https://docs.temporal.io/encyclopedia/event-history/event-history-typescript) does the same for payments and orders. Save the answer in the same file as the bread, and write the file in one piece. If your items live elsewhere, give each command a number, so that it is done once.

**Store greetings by situation.** A semantic cache finds a sentence with a similar meaning and gives back its old answer. It does not know who is speaking to whom. So the village first matches the person and the feeling, and only then the words.

**About the secrets test.** It ran each evening at 18:00 for every adult and changed rumours, debts, hidden love, secret meetings, money and memories, one at a time. The question was always what the person knows about somebody. The 47 leaks were 37 of love, 9 of debts and 1 of money. To see that the test sees anything, I also counted people who did know: there the prompt changed in 3,721 of 4,833 checks. Nearly all the others are rumours, because I counted the person a rumour is about as knowing it, and because old news drops out of the few memories a prompt carries. The kit's test changed the prompt in all 684 such checks. After the repairs a prompt has 11,063 characters on average. The 83 facts that a person does not know would add about as much again.

**Time.** On a shared 2.1 GHz server, one step of the kit with 35 people took 0.17 ms of processor time on average. **I did not measure the kit on a phone.**

If you try it, write to me on [LinkedIn](https://www.linkedin.com/in/yusuftopkaya) and tell me what your first NPC did. I build this with Claude Code, which is a co-author on the commits.
