/**
 * The animation skill.
 *
 * Why this exists as a long string rather than a style guide: a model that is
 * asked to "make the animation better" produces something that looks like
 * animation and reads as noise. Every failure in the reference sessions was one
 * of a small number of specific mistakes, and each one is checkable before the
 * clip is ever played. So this is written as numbers and rules that can be
 * applied, not as advice.
 *
 * Sources for the numbers below: Roblox's own animation editor documentation
 * (keyframe interpolation, easing styles and directions, animation priority),
 * the `KeyframeSequence`/`Pose`/`Motor6D` object model, and two reference
 * weapon-handling traditions that this has to reproduce: the first-person
 * viewmodel approach used in shooter tutorials, and the specific handling of a
 * karambit in Counter-Strike and Valorant, where the knife is held in a reverse
 * grip with the index finger through the ring and the blade below the hand.
 *
 * Where a value is a judgement rather than a measurement, it says so, and says
 * which way to move it.
 */

export const ANIMATION_SKILL_NAME = 'roblox-animation';

export const ANIMATION_SKILL_SUMMARY =
  'How to build and fix Roblox character, first-person viewmodel and weapon animation: keyframe counts, easing, foot planting, grip, and the numbers for a karambit.';

export const ANIMATION_SKILL = `# Roblox animation, in numbers

This is a checklist with values. Every rule below exists because breaking it produces a specific, recognisable defect, and every defect is named so it can be looked for.

Animation in Roblox is **forward kinematics through a chain of \`Motor6D\` joints**. Each joint is a parent part, a child part, a \`C0\` and a \`C1\`, and a \`Transform\` that the \`Animator\` writes. An animation is a tree of rotations over time, one branch per joint. This matters because it decides what a tool can do: you author joint rotations, so child angles **compound with the parent**. A shoulder rotated 40 degrees and an elbow rotated 70 degrees puts the forearm 110 degrees from vertical, not 70.

## The five poses

Every action, one-shot or loop, is built from five poses. Not four, not seven.

| Pose | Purpose | Timing |
| --- | --- | --- |
| Anticipation | Move opposite to the action, so the strike reads | 3-5 frames |
| Wind-up | The extreme rearward pose | 2-3 frames after anticipation |
| Contact | The extreme forward pose, at speed | 1-2 frames |
| Follow-through | Overshoot past contact | 2-4 frames |
| Recovery | Return to neutral or to the idle | 8-14 frames |

A strike with no anticipation reads as a teleport. A strike with no follow-through reads as a freeze. Both are more obvious than a wrong angle.

## Keyframe count

- **3-5 keyframes for a simple action.** Roblox interpolates between them.
- A fast motion needs keys every 3-4 frames at 30 fps through the fast part only, because interpolation over a long gap reads as a straight line where an arc belongs.
- A keyframe on every frame is the most common beginner mistake: it bloats the file, makes the curve uneditable, and does not add smoothness that easing would not have given.
- Audit by deletion: if removing a keyframe does not visibly change the clip, it was not doing anything.

## Easing

Roblox's \`Enum.PoseEasingStyle\` has exactly five values. There is no Quad, Quart or Quint in this enum, whatever a web tutorial says: \`Linear\`, \`Constant\`, \`CubicV2\`, \`Elastic\`, \`Bounce\`. (The animation editor UI shows \`Cubic\`; the enum member is \`CubicV2\`.)

\`\`\`lua
pose.EasingStyle = Enum.PoseEasingStyle.CubicV2
pose.EasingDirection = Enum.PoseEasingDirection.Out
\`\`\`

- **Linear** for a robot, a conveyor, a camera pan. Never for a living thing.
- **CubicV2 + Out** for almost everything that settles: a head turn, a hand raise, a weapon returning to rest. This is the default that should be reached for first.
- **CubicV2 + In** into a contact. The motion accelerates into the hit; easing *out* into a contact makes the strike decelerate at the exact frame it should be fastest, and the whole clip reads soft. This is the single most common easing error in weapon animation.
- **Bounce + Out** for a landing or a heavy object arriving.
- **Elastic** for rubber and for a cartoony overshoot. Elastic on a knife looks like jelly and should not be used for metal.
- **Constant** to snap. Pair it with a zero-length gap, or the pose holds for that gap.

Easing is per keyframe and applies to the interval **after** it. A keyframe's easing does not affect the motion that arrives at it, only the motion that leaves it. Getting this backwards is why "I set the contact to ease in and it still stops short" happens.

## Foot planting

Foot sliding is the most recognisable flaw in generated animation, and it is a position error, not a timing error. Frame rate, easing and playback speed cannot fix it: they change how the error is presented.

- The planted foot's **world** position must not change during its stance, in every frame of that stance.
- Counter-rotate the support ankle so the sole stays flat: \`Foot.X ≈ -(UpperLeg.X + LowerLeg.X)\`. Without this the foot tilts with the leg and the character looks like it is standing on a slope.
- Do not animate a root translation that does not match stride length. Stride and root speed are one decision, made once.
- Test it by scrubbing frame by frame with a floor grid visible, watching **one sole** through a step. If it moves while the other foot is airborne, it slides.

### Walk cycle, four poses

Contact (heel down, opposite arm forward), down (lowest, weight absorbed), passing (support leg vertical, other knee passing), up (highest, pushing off the toes). Both halves of the cycle are the same four poses mirrored. A walk with only contact and passing reads as a limp.

## Upper body only

An arm swing, a wave, a knife flourish should keyframe **only** the joints it needs. If an upper-body clip has keys on the legs, it fights the walk cycle.

- Body-group isolation: keys on \`UpperTorso\`, \`Head\`, \`LeftUpperArm\`, \`RightUpperArm\` and children only.
- \`AnimationPriority.Action\` for a one-shot. \`Idle\` for an idle. \`Movement\` for locomotion.
- Only one animation at \`Action\` or above should play per body group at a time. Two at the same priority and weight 1 blend, and the blend is what "mushy" means.
- \`AnimationTrack:Play(fadeTime)\` and \`:Stop(fadeTime)\` default to 0.1 s. A \`fadeTime\` of 0 makes a snap. Stopping and starting in the same frame makes a flicker.

## First-person viewmodel

A first-person rig is **not** the character. It is a separate model parented to the camera, and it exists because the real character is hidden in first person and its arms are in the wrong place for the screen.

The structure that works, and why each part is there:

1. \`workspace.CurrentCamera\` is the parent. Anything parented to the camera moves with it for free, with no per-frame work.
2. The rig's root part is **anchored**. This is not optional: an unanchored root is in continuous freefall, and re-setting its \`CFrame\` every frame snaps it back without ever clearing the velocity it accumulated. That is the "gun flings away" bug, and it is always this.
3. Position each frame after the camera has been positioned:

\`\`\`lua
RunService:BindToRenderStep('ViewModel', Enum.RenderPriority.Camera.Value + 1, function(dt)
    rig:PivotTo(camera.CFrame:ToWorldSpace(offset))
end)
\`\`\`

\`RenderPriority.Camera.Value + 1\` is the whole point. \`RenderStepped\` fires before the camera is updated, so a viewmodel moved there is one frame behind and jitters when the view turns. This single value is the difference between "smooth" and "why does it feel cheap".

4. Hide the real character with \`LocalTransparencyModifier = 1\` per part, every frame. The engine re-sets it as the camera moves.
5. Never make the viewmodel the character. Animations do not replicate to a model that is not the character, so a viewmodel needs its own \`Animator\` and its own \`AnimationTrack\`s, played locally, in step with the character's.

### Offset, the one number that decides whether it looks right

The viewmodel's offset from the camera is a \`CFrame\` in camera space. These are the values that read as a weapon held by a person, with the camera at the eye:

| Value | Hip | Aiming |
| --- | --- | --- |
| X (right) | +0.6 to +1.0 | -0.15 to 0 |
| Y (up) | -0.9 to -1.2 | -0.18 to -0.24 |
| Z (back) | -1.0 to -1.6 | -0.5 to -0.8 |
| Pitch (deg) | -2 to +2 | 0 |
| Yaw (deg) | +2 to +8, inward | 0 |
| Roll (deg) | -3 to +3 | 0 |

Rules that catch the failures:

- **Near plane.** A hip pose closer than about 1 stud to the camera clips the weapon into the near plane and the barrel disappears when you look down. Keep hip Z at -1.0 or further.
- **Aim pose.** In the aim pose, the rear sight and front sight must be on the camera's forward axis, or the shot does not land where the crosshair is. Put an invisible \`AimPart\` in the weapon with its LookVector **down the barrel** and UpVector up, then lerp the rig between the two offsets:

\`\`\`lua
offset = hipOffset:Lerp(aimOffset, aimAlpha)
aimAlpha += ((aiming and 1 or 0) - aimAlpha) * math.min(dt * 15, 1)
\`\`\`

  The \`dt * 15\` is a 15-per-second approach: about 0.15 s to most of the way. Slower reads as heavy, and 8-10 is the range for a large weapon.
- **Right-handed.** The weapon sits right of centre, because the hand does. Centring it looks wrong and reads as a mistake.
- **The hands must be on the weapon.** If the arms are part of the viewmodel, their grips are fixed relative to it; if the arms are the character's, the shoulders must be driven to the grip, not the other way round.

### Sway and bob

- Sway is the viewmodel lagging the camera. Impulse a spring with the negated camera rotation delta, per frame:

\`\`\`lua
swaySpring:shove(Vector3.new(-delta.X / 1000, delta.Y / 400, 0))
\`\`\`

  A divisor around 1000 for yaw and 400 for pitch is a restrained amount; smaller numbers are stronger. Aiming at least halves it.
- Bob is a vertical sine driven by speed, not by time alone: \`sin(phase) * amount * (speed / walkSpeed)\`, with \`phase += dt * bobSpeed\`. At walk speed the amplitude should be **0.15-0.3 studs**. Above 0.4 it is nauseating, which is a real cost to a real player.
- Bob the viewmodel, never the camera, unless the camera bob is under about 0.05 studs. Camera bob is the fastest way to make a first-person game unplayable for someone who gets motion sick.
- Both are **per-frame impulses**, so the peak differs with frame rate even when the total is the same. Run the spring at a fixed sub-step if the peak matters.
- When still, everything settles. A viewmodel that moves while standing still reads as broken, and a fidget idle should be an animation, not noise in the sway.

### Recoil

Recoil is two things, and only doing one is why a shot feels weak:

1. **The weapon kicks.** Impulse the viewmodel's recoil spring backwards along Z and rotate it up: a few degrees of pitch for a pistol, more for a rifle.
2. **The camera kicks.** A few degrees of pitch, recovering over roughly 0.1-0.3 s.

Both return to zero. A weapon that stays displaced after the shot has broken the rest pose and every following frame is wrong.

## Holding a karambit

The karambit is held **in reverse grip**: the index finger through the ring, the blade protruding from the **bottom** of the fist, curving forward, tip toward the little finger side. The ring sits at the base of the index finger, close to the palm; the first knuckle, not the fingertip.

Why this matters for the model and not just the pose: the blade's \`C0\` must be authored so that the ring is at the index finger's base and the blade's curve points away from the forearm. A karambit modelled and gripped like a straight knife puts the blade through the wrist, and the animation then "fixes" it by bending the wrist into a position a person could not hold.

Values that reproduce the CS2/Valorant handling, in degrees from the neutral arm:

| Pose | Shoulder | Elbow | Wrist |
| --- | --- | --- | --- |
| Rest, blade down | 10-15 out | 25-35 | 0, blade along the forearm |
| Anticipation | 5 back | 45-55 | 10 in |
| Contact, slash | 40-50 across | 20-25 | 25 out |
| Follow-through | 55-65 across | 15 | 15 out |
| Recovery | back to rest | back to rest | back to rest |

- **Keep shoulder + elbow under about 120 degrees total** for a guard. Above that the forearm points up over the shoulder and the knife is behind the head.
- The slash is mostly **wrist and shoulder**, not elbow. An elbow-driven karambit slash reads as a punch.
- The blade travels in an arc at the tip, not a straight line. Key the contact pose at the point where the tip has the fastest arc, and put the pitch change on the frame before it.

### The ring spin

The spin is the karambit's signature move and it is a **thumb/finger pivot around the ring**, not a wrist rotation.

- One full rotation is 360 degrees about the ring's axis, which is roughly the index finger's axis: the blade goes down, forward, up, and back.
- Use \`Constant\` easing with keys every 45-90 degrees. \`CubicV2\` on a spin produces a wobble that reads as a mistake, because a real ring spin is closer to constant angular velocity than an eased one.
- A spin that is not a full multiple of 360 ends facing a random direction. Snap the last key to the first key's orientation.
- Duration: 0.35-0.5 s for one rotation. Slower reads as a display, faster reads as a glitch.

### Draws and inspects

What actually sells the handling, in order of value per keyframe:

1. **The draw** is a rotation into the grip, not the knife appearing. 6-10 frames from off-screen or from the belt to the rest pose, with 2 frames of overshoot past the rest and 3 settling back.
2. **The inspect** is a small wrist roll and a blade turn toward the camera, 2-3 s, returning exactly to rest.
3. **The idle** is a 2-4 degree breath on the wrist and a slight blade sway. It is the difference between a held object and a prop glued to the hand.

## What to change first, when "the animation is bad"

In order, because these are ordered by how much each one costs the result:

1. Easing: linear keys, or \`Out\` into a contact. Fix this and the clip improves before any angle changes.
2. Missing anticipation or follow-through. Add both.
3. Foot sliding on anything that stands. Fix the planted foot's world position.
4. Too many keyframes. Delete until it breaks, then put one back.
5. Angles. Only after the four above.

## How to check without playing

- \`Enum.PoseEasingStyle\` has no Quad. If a script references one, it will error, and the error is the answer.
- A \`KeyframeSequence\` with \`Loop\` set repeats without interpolating the last frame back to the first. Duplicate the first pose as the last or there is a visible tick every cycle.
- \`Motor6D.Transform\` is the animation channel. Writing \`C0\` in an animation is not, and writing \`Transform\` from a script while an \`Animator\` is playing is overwritten.
- Wrap every edit in \`ChangeHistoryService:TryBeginRecording\` / \`FinishRecording\` so the person can undo it as one step. A generated animation is usually wrong on the first try, and undo is how it gets fixed.
`;

/**
 * The short form, for a turn that cannot afford the whole document.
 *
 * The bridge types into a composer, so every token here is a visible round trip
 * and a cost. This is the part that changes behaviour; the rest is reference.
 */
export const ANIMATION_SKILL_COMPACT = `Animation rules, in order of what fixes the most:
Five poses: anticipation (3-5 frames), wind-up, contact (1-2), follow-through (2-4), recovery (8-14). No anticipation reads as a teleport; no follow-through reads as a freeze.
3-5 keyframes per action. Keys every 3-4 frames only through a fast motion. If deleting a keyframe changes nothing, delete it.
Easing: CubicV2+Out to settle, CubicV2+In into contact, Linear never for something alive, Constant for a snap or a spin. Enum.PoseEasingStyle has exactly Linear, Constant, CubicV2, Elastic, Bounce; there is no Quad.
Foot sliding is a position error: the planted foot's world position must not move during stance, and Foot.X ≈ -(UpperLeg.X + LowerLeg.X).
Viewmodel: parent to camera, root anchored, move at RenderPriority.Camera.Value + 1 (RenderStepped is one frame late and jitters). Hip offset about (0.7, -1.0, -1.3) and 2-8 degrees yaw; inside 1 stud of the camera clips the near plane.
Sway divisor about 1000 yaw / 400 pitch; bob 0.15-0.3 studs at walk speed; bob the weapon, not the camera.
Karambit: reverse grip, index finger through the ring to the base of the finger, blade below the fist curving away from the forearm. Keep shoulder + elbow under 120 degrees. Slash is wrist and shoulder, not elbow. Ring spin is 360 degrees about the finger axis with Constant easing over 0.35-0.5 s.`;

/**
 * Does this turn need the animation skill?
 *
 * Matching on the word "animation" alone misses the case that matters most:
 * the person describes the symptom ("the knife is in the wrong place", "it
 * slides", "it looks stiff") and never says the word. So the test is on the
 * vocabulary of the defects as well as the subject.
 */
const ANIMATION_WORDS = [
  'animat', 'keyframe', 'keyframed', 'easing', 'ease in', 'ease out',
  'motor6d', 'pose', 'tween', 'idle', 'walk cycle', 'bob', 'sway',
  'viewmodel', 'view model', 'first person', 'first-person',
  'karambit', 'knife', 'sword', 'tool grip', 'grip', 'drag', 'recoil',
  'playback speed', 'stiff', 'robotic', 'janky', 'slides', 'sliding',
  'float', 'floating', 'snap', 'smooth',
];

export function turnNeedsAnimationSkill(text: string): boolean {
  const haystack = text.toLowerCase();
  return ANIMATION_WORDS.some((word) => haystack.includes(word));
}
