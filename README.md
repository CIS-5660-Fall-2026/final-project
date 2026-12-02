# Final Project - Ziqiu Wang

### Design Doc

#### Introduction & Goal

When I was young, I was obsessed with the puzzle game *Tower of the Sorcerer* (魔塔). In this game, players have to carefully plan their movement inside each level and manage limited resources like keys, HP, and gold to reach the topmost level of the tower, beat the final boss, and save the alleged "hostage princess".

Although the levels of 魔塔 are carefully designed to make the game challenging and intriguing, I've always wondered if a procedural level generator could produce floors compelling enough to serve as prototypes or inspiration for level designers. This project aims to make a browser game that procedurally generates playable dungeon floors. The player starts at the entrance and tries to reach the stairs alive by deciding which monsters to fight, which doors to open, and when to collect upgrades. Every generated floor should have at least one winning route and one decision that affects the outcome (e.g. whether I should drink an HP potion before or after fighting an enemy). For the final demo, I want to show at least three seeds with different routes or resource decisions as well as their possible solutions.

#### Inspiration & References

As mentioned above, *Tower of the Sorcerer* will be my gameplay reference. The monsters, doors, and resources are visible to the player so that they can think through a route before taking any action. *DungeonUp* is a related example that uses procedural levels; the player gets to solve random levels each time they respawn. See [original *Tower of the Sorcerer* project page](https://wwajp.com/mtower/), and [*DungeonUp*](https://store.steampowered.com/app/388620/DungeonUp/).

Below are some screenshots of *Tower of the Sorcerer* from [Thinky Games](https://thinkygames.com/games/tower-of-the-sorcerer/).

![Tower of the Sorcerer dungeon layout](https://static.prod.thinkygames.com/uploads/screenshots/60c19019-4a38-4486-a4d8-d0b6f67d6a9c/a4bce242-6dbd-41b7-86ca-5e1e6a18090e-384x216.png)
![Tower of the Sorcerer floor showing monsters, keys, and potions in a compact grid](https://static.prod.thinkygames.com/uploads/screenshots/60c19019-4a38-4486-a4d8-d0b6f67d6a9c/1ea411d7-b709-49ac-b5de-939e305005be-384x216.png)

For the art, I plan to use the texture atlases from ckcz123's HTML5 魔塔 template. See [mota-js on GitHub](https://github.com/ckcz123/mota-js), and [texture atlases](https://github.com/ckcz123/mota-js/tree/master/project/materials).

#### Specification

- **Floors:** Each floor is a 11×11 grid containing walls, corridors, an entrance (where the player spawns), and exit stairs. The player can play a certain floor by entering a seed. They may also restart the current floor.
- **Movement and resources:** The player can use the arrow keys to move one tile at a time. Doors consume a key of the corresponding color. Potions restore HP, and a sword or shield pickup increases attack or defense respectively.
- **Deterministic combat:** At least two types of stationary monsters act as obstacles. Stepping into a monster resolves the fight based on the current stats. Ideally, the UI should show the predicted HP cost before the player fights an enemy. The player cannot step into an enemy if the HP cost is higher than their current HP (so a softlock means defeat).
- **Solution replay:** A winning action sequence should be stored for each accepted floor so that it can be replayed to verify that the floor is beatable and check the floor's difficulty.

#### Techniques & Methods

1. **Generate each floor around an intended decision.** Start with a small pattern, like two doors that compete for one key, or a detour that lets the player upgrade before a fight. Pick the room connections and resource values, then lay out the rooms, walls, and corridors on the grid. Vary the pattern, placement, and stats with the seed. For example, a player with 12 HP might choose between a potion that adds 4 HP before a 14-HP fight and a sword that reduces the fight cost to 6 HP. Both routes work, but with different amounts of HP left over. Separating the puzzle structure from the physical layout is inspired by Dormans's discussion about separating missions and spaces ([Dormans, *Adventures in Level Design*](https://pcgworkshop.com/archive/dormans2010adventures.pdf)).
2. **Check that the floor is beatable.** The solver uses flood fill to see where the player can walk and which doors, monsters, or items they can reach. It then tries one legal action, like spending a key to open a door. It repeats this step with the updated position, HP, stats, and keys. A bitmask keeps track of opened doors, defeated monsters, and collected items. When a choice leads to a dead end, the solver backs up and tries another one. This is basically depth-first search, and memoization lets the solver skip states it has already checked. A generated floor is kept only if the solver finds a way to reach the exit stairs alive. I may need to reference this paper, [Balyo and Froleyks, *AI Assisted Design of Sokoban Puzzles Using Automated Planning*](https://froleyks.de/assets/pdf/Balyo%20and%20Froleyks%20-%202021%20-%20AI%20assisted%20design%20of%20sokoban%20puzzles%20using%20automated%20planning.pdf), when implementing the solver.
3. **Check whether the puzzle is at least somewhat challenging.** For example, for a floor with two doors, I'll check that the player has to open at least one of the doors to beat the level. Then I'll use the solver to compare the most HP the player can finish with on each route. Both routes should be beatable, with one leaving noticeably more HP. This can then be used to control the difficulty level of the floor.
4. **Render the board with WebGPU.** Draw the tiles and sprites as instanced quads sampled from texture atlases with nearest-neighbor filtering. Floor generation, solution search, and gameplay will be done with TypeScript on the CPU.

#### Design

The generator creates a candidate floor from a seed. The solver checks the floor against the game rules. The game then loads an accepted floor and passes its current state to the renderer.

```mermaid
flowchart TD
    Seed[Seed] --> Generator[Floor generator]
    Generator --> Candidate[Candidate floor]
    Candidate --> Solver[Solver and difficulty checks]
    Rules[Movement and combat rules] --> Solver
    Solver -->|Try another candidate| Generator
    Solver -->|Accept floor| Game[Game state and input]
    Rules --> Game
    Game --> Renderer[WebGPU renderer]
```

#### Timeline

| Days | Tasks |
| --- | --- |
| Nov 5–11 (Milestone 1) | Make one floor manually to test movement, combat, and pickups. Implement the solver and add the first puzzle pattern. Be able to show the basic generator output and a verified solution. |
| Nov 12–18 | Add the second puzzle pattern and difficulty checks. Test a beatable and unbeatable floors, as well as floors with shortcuts so I can check that the solver and filters behave as expected. |
| Nov 19–23 (Milestone 2) | Finish the WebGPU tile rendering, damage previews, seed controls, and solution playback. |
| Nov 24–30 (Final Submission) | Finish up anything I didn't get to complete, prepare the browser demo and presentation, and finish the README. |


### Milestone 1

For this milestone, I first started with a hard-coded demo floor just to get the movement, combat, and pickups working. Then, I wrote a random floor generator. I created procedural rooms and corridors for each floor by making random cuts across the 11x11 grid, with one-tile-thick walls placed in between. To join these rooms and corridors, I cut random openings in the walls to create a spanning tree, and a random leaf of the spanning tree was chosen as the exit room or corridor. The starting room containing the entrance was also randomly chosen from all spaces other than this exit room or corridor. To make the floor more interesting, I cut a few extra openings so that each room or corridor may be accessed through more than one passage.

For the placement of monsters and doors, I put guards at all entrances to the exit room and also filled about 80% of the other openings with doors or slimes. For the placement of resources, I placed a free key in the starting room containing the entrance so that the player is not immediately blocked by doors when they spawn. Then I used a flood fill from the entrance to randomly put every potion and sword outside the free region (i.e. the area the player can reach from the entrance for free). I also placed extra slimes in corridors or next to the resources and put any extra keys far (at least 6 walking steps away) from the entrance or beyond the free region. Thus, this entire setup makes sure that there is usually some cost if the player wants to access any resource (except the free key). Just to get more variations, each potion or sword gets a random HP or attack upgrade, and each guard gets a random HP (all within some set ranges).

Once I tested that the generator was working as expected, I started implementing the solver to check that the generated floors were beatable. Starting from the entrance, the solver performs a breadth-first flood fill to quickly run through all free empty tiles. Then, it uses depth-first search to try each decision point, starting a new recursive flood fill. Upon each move, the solver updates the game state's player position, HP, attack, number of keys, and which interactable tiles have been cleared. This last field uses a bitmask to represent all interactable tiles so that the state data is compressed; a cleared tile (represented by a 1 at the corresponding bit) will be treated as empty in the following moves. Visited states are recorded so that states that have been checked already will be skipped to save time and memory. The floor is kept (proven beatable) if the solver can reach the exit alive having picked up a potion and a picks up a sword.

The live demo is [here](https://ziqiu-wang.github.io/final-project/). The user can generate a floor simply by entering a seed string. Player stats are shown above the board. A winning route found by the solver is also displayed below the board.

I was essentially able to complete all tasks for Milestone 1 planned in the design doc, as well as most of Milestone 2 tasks, except for the WebGPU rendering part.


### Milestone 2

For this milestone, I focused on completing the rendering part so the board would look like a real game. Using WebGPU, I drew the floor tiles with `mota-js` sprite sheets and texture atlases (as planned in the design doc). To make the rendering efficient, I batched tiles using the same sprite sheet or texture. The player character faces the last direction the player moved, just like in the original game.

### Final Submission

I had completed all of my original goals by Milestone 2. You can try the generator live [here](https://ziqiu-wang.github.io/final-project/). Here is a short video showing the generation tool and a quick floor run:



### Postmortem

The project was challenging but very fun to work on. The most difficult parts were choosing the best algorithms and data structures for floor generation, tile placement, and the solver, as well as hand-tuning the various parameters and ranges for randomization so the generated floors are challenging, interesting, yet still beatable. Where should I place the slimes and swords so the floor doesn't feel boring, and what's the most efficient algorithm to place them? Figuring out answers to these kinds of questions took plenty of trial and error, plus a lot of research.

I was able to accomplish all of my original goals, and I will continue to work on this project after this semester ends to bring it to the next level. There are many things I want to add to this project: animations, more puzzles and types of decision points (monsters, types of keys, types of pickups, and maybe even NPC's), floor import/export functionalities with a level editor, as well as a more efficient solver (even though this problem is NP-hard).
