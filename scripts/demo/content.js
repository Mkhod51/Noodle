// Made-up modules for screenshots and videos. Everything here was written for Noodle, so all of it can be shown in public.
// Each subtopic: name, two paragraphs, a formula, a diagram, the key idea, questions with answers, and quiz questions
// as [ask, right, wrong, wrong, why].
const s = (name, text, formula, diagram, key, questions, quiz) => ({ name, text, formula, diagram, key, questions, quiz });
const R = String.raw;

export const MODULES = [
  { code: 'PHY101', name: 'Waves and Light', days: 41, topics: [
    ['Describing waves', [
      s('What a wave carries', ['A wave moves energy from one place to another without moving the material along with it. A cork on a pond bobs up and down as ripples pass, but it stays roughly where it was.', 'In a transverse wave the material moves across the direction of travel. In a longitudinal wave, such as sound, it moves back and forth along it.'], R`y(x,t) = A\sin(kx - \omega t)`, 'wave', 'Energy travels. The material only oscillates about where it started.',
        [['A cork floats on a pond as ripples pass. Describe its motion, and explain what the ripples carry from one side of the pond to the other.', 'The cork moves **up and down** about a fixed point. The ripples carry **energy**, not water, across the pond.']],
        [['What does a wave transfer?', 'Energy', 'Matter', 'Both energy and matter', 'The material oscillates about a fixed place, while energy moves on.'], ['Sound in air is which kind of wave?', 'Longitudinal', 'Transverse', 'Neither', 'Air moves back and forth along the direction the sound travels.']]),
      s('Wavelength, frequency and speed', ['The wavelength is the distance between neighbouring crests. The frequency is how many crests pass a point each second.', 'In one period the wave moves forward by exactly one wavelength, which ties the two together through the speed.'], R`v = f\lambda = \frac{\lambda}{T}`, 'wave', 'The medium sets the speed. The source sets the frequency. The wavelength follows.',
        [[R`A string carries waves of wavelength $0.40$ m at a frequency of $15$ Hz. Find the speed of the waves, and the time a crest takes to travel $3.0$ m.`, R`Use $v = f\lambda$:

$$v = 15 \times 0.40 = 6.0 \text{ m/s}$$

Then $t = d/v = 3.0/6.0$, so the crest takes **0.50 s**.`], [R`The frequency on the same string is doubled. State what happens to the speed and to the wavelength.`, R`The string has not changed, so the **speed stays the same**. Since $\lambda = v/f$, the **wavelength halves** to $0.20$ m.`]],
        [['The frequency doubles and the medium stays the same. What happens to the wavelength?', 'It halves', 'It doubles', 'It stays the same', R`The speed is fixed by the medium, so $\lambda = v/f$ halves.`], [R`A wave has $f = 5$ Hz and $\lambda = 2$ m. How fast is it?`, '10 m/s', '2.5 m/s', '0.4 m/s', R`$v = f\lambda = 5 \times 2 = 10$ m/s.`]]),
      s('Energy and amplitude', ['The energy a wave carries depends on the square of its amplitude, so doubling the height of a wave gives four times the energy.', 'Spreading out weakens a wave. From a small source, the intensity falls with the square of the distance.'], R`I \propto A^2, \qquad I = \frac{P}{4\pi r^2}`, 'spread', 'Twice the amplitude means four times the energy.',
        [[R`A small speaker gives out $12$ W of sound equally in all directions. Find the intensity $2.0$ m away.`, R`$$I = \frac{P}{4\pi r^2} = \frac{12}{4\pi \times 4.0} \approx 0.24 \text{ W/m}^2$$

The intensity is about **0.24 W/m²**.`]],
        [['A wave’s amplitude triples. What happens to its intensity?', 'It becomes 9 times as large', 'It becomes 3 times as large', 'It becomes 6 times as large', R`$I \propto A^2$, and $3^2 = 9$.`], ['You move twice as far from a small source. The intensity becomes', 'a quarter', 'a half', 'an eighth', 'The same power spreads over four times the area.']]),
    ]],
    ['When waves meet', [
      s('Superposition', ['When two waves overlap, the displacement at each point is the sum of the two. Afterwards each carries on as if nothing had happened.', 'Crests that line up add to make a bigger wave. A crest on a trough cancels.'], R`y = y_1 + y_2`, 'super', 'Add the displacements, not the energies.',
        [[R`Two pulses of heights $+3$ cm and $-1$ cm travel towards each other on a rope. State the displacement where they fully overlap, and describe the rope after they pass.`, R`Displacements add: $3 + (-1) = $ **+2 cm**. Afterwards **both pulses carry on unchanged**.`]],
        [['Two equal waves meet exactly out of step. What do you see there?', 'No displacement', 'Twice the displacement', 'The same displacement', 'Each crest sits on a trough, so they cancel.'], ['After two pulses pass through each other, they', 'carry on unchanged', 'are both smaller', 'swap shapes', 'Superposition only lasts while they overlap.']]),
      s('Two-source interference', ['Two sources in step make a pattern of bright and dark fringes. What matters is how much further one wave has travelled than the other.', 'A path difference of a whole number of wavelengths gives a maximum. A half wavelength over gives a minimum.'], R`d\sin\theta = m\lambda`, 'slits', 'Whole wavelengths add up. Half wavelengths cancel.',
        [[R`Light of wavelength $600$ nm passes through two slits $0.30$ mm apart onto a screen $2.0$ m away. Find the spacing of the bright fringes.`, R`For small angles the spacing is

$$\Delta y = \frac{\lambda L}{d} = \frac{600\times10^{-9} \times 2.0}{0.30\times10^{-3}} = 4.0\times10^{-3} \text{ m}$$

The fringes are **4.0 mm** apart.`], ['The slits in the last question are moved closer together. State and explain what happens to the fringes.', R`They **spread further apart**, because $\Delta y = \lambda L/d$ grows as $d$ shrinks.`]],
        [['The path difference at a dark fringe could be', R`$1.5\lambda$`, R`$2\lambda$`, R`$\lambda$`, 'A half wavelength over a whole number puts a crest on a trough.'], ['You swap red light for blue. The fringes', 'move closer together', 'move further apart', 'stay where they are', R`Blue has a shorter wavelength, and the spacing is $\lambda L / d$.`]]),
      s('Standing waves', ['A wave that meets its own reflection can stand still. Some points, the nodes, never move, and others swing the most.', 'A string fixed at both ends only fits a whole number of half wavelengths, which is why a guitar string has a definite note.'], R`f_n = \frac{n v}{2L}`, 'standing', 'Fixed ends are nodes, so only certain wavelengths fit.',
        [[R`A guitar string $0.65$ m long carries waves at $286$ m/s. Find its lowest frequency, and the frequency of its third harmonic.`, R`$$f_1 = \frac{v}{2L} = \frac{286}{1.30} = 220 \text{ Hz}$$

The third harmonic is $3f_1 = $ **660 Hz**.`]],
        [['What is at each fixed end of a string?', 'A node', 'An antinode', 'It depends on the note', 'A fixed end cannot move.'], ['Pressing a string to make it shorter makes the note', 'higher', 'lower', 'quieter', R`$f = v/2L$ grows as $L$ shrinks.`]]),
    ]],
    ['Light', [
      s('Refraction', ['Light slows down as it goes into glass. If it arrives at an angle, one side of the beam slows first and the beam turns towards the normal.', 'The refractive index says how much slower: light in a material travels at c divided by n.'], R`n_1\sin\theta_1 = n_2\sin\theta_2`, 'refract', 'Into a slower material, light bends towards the normal.',
        [[R`Light passes from air into glass of refractive index $1.50$ at $40^\circ$ to the normal. Find the angle in the glass.`, R`By Snell’s law,

$$\sin\theta_2 = \frac{1.00 \times \sin 40^\circ}{1.50} = 0.429$$

so $\theta_2 \approx $ **25°**. It is smaller, as it should be going into a slower material.`]],
        [['Light goes from glass into air at an angle. It bends', 'away from the normal', 'towards the normal', 'not at all', 'It speeds up as it leaves the glass.'], [R`In a material with $n = 2$, light travels at`, R`$c/2$`, R`$2c$`, R`$c$`, R`$v = c/n$.`]]),
      s('Total internal reflection', ['Light trying to leave glass at a shallow enough angle cannot get out at all. It is reflected back inside, with nothing lost.', 'Optical fibres carry phone calls across oceans this way.'], R`\sin\theta_c = \frac{n_2}{n_1}`, 'tir', 'It only happens going from a slower material to a faster one.',
        [[R`Find the critical angle for light in water, $n = 1.33$, meeting air.`, R`$$\sin\theta_c = \frac{1}{1.33} = 0.752$$

so $\theta_c \approx $ **49°**.`]],
        [['Total internal reflection can happen going from', 'glass to air', 'air to glass', 'air to water', 'The light has to start in the slower material.'], ['Beyond the critical angle, how much light gets out?', 'None', 'Half', 'It depends on the colour', 'All of it is reflected.']]),
      s('Diffraction', ['Waves spread out after a gap. The spreading is greatest when the gap is about the size of the wavelength.', 'It sets the limit on what a microscope or a telescope can tell apart.'], R`\sin\theta = \frac{\lambda}{a}`, 'gap', 'A narrower gap spreads the wave more.',
        [['You can hear someone round a corner but not see them. Explain why.', 'Sound has a wavelength of around a metre, close to the width of a doorway, so it **diffracts strongly**. Light’s wavelength is about a million times smaller, so it hardly spreads at all.']],
        [['Making a gap narrower makes the wave spread', 'more', 'less', 'the same', R`$\sin\theta = \lambda/a$ grows as $a$ shrinks.`], ['Which spreads most through a doorway?', 'A low note', 'Red light', 'Blue light', 'Its wavelength is closest to the size of the door.']]),
    ]],
  ], papers: [
    { name: 'Past paper 1', time: '1 hour 30 minutes', answer: 3, questions: [
      [[2, R`A wave on a rope has wavelength $0.80$ m and frequency $5.0$ Hz. Find its speed, and how long one crest takes to travel $10$ m.`, 6, R`$v = f\lambda = 5.0 \times 0.80 = $ **4.0 m/s**. The time is $10/4.0 = $ **2.5 s**.`],
        [3, R`The amplitude is doubled. State how many times as much energy the wave now carries, with a reason.`, 4, R`**Four times** as much, because the energy goes with the **square of the amplitude** and $2^2 = 4$.`]],
      [[5, R`Light of wavelength $500$ nm passes through two slits $0.25$ mm apart. Find the spacing of the bright fringes on a screen $1.5$ m away.`, 6, R`$$\Delta y = \frac{\lambda L}{d} = \frac{500\times10^{-9} \times 1.5}{0.25\times10^{-3}} = 3.0\times10^{-3} \text{ m}$$

The fringes are **3.0 mm** apart.`],
        [6, R`A string $0.50$ m long is fixed at both ends and carries waves at $200$ m/s. Find its lowest frequency.`, 4, R`$$f_1 = \frac{v}{2L} = \frac{200}{1.00} = 200 \text{ Hz}$$

The lowest frequency is **200 Hz**.`]],
      [[7, R`Light goes from air into plastic of refractive index $1.40$ at $30^\circ$ to the normal. Find the angle in the plastic.`, 5, R`$$\sin\theta_2 = \frac{\sin 30^\circ}{1.40} = 0.357$$

so $\theta_2 \approx $ **21°**.`],
        [8, R`Find the critical angle for light trying to leave the same plastic into air, and say what happens beyond it.`, 5, R`$\sin\theta_c = 1/1.40 = 0.714$, so $\theta_c \approx $ **46°**. Beyond it **no light gets out**, and all of it is reflected back inside.`]],
      [[9, R`Sound of wavelength $0.90$ m and light of wavelength $500$ nm both reach a doorway $0.90$ m wide. Say which spreads out more on the other side, and explain why.`, 6, R`The **sound** spreads out far more, because its wavelength is **about the width of the doorway**. The light’s is more than a million times smaller, so it hardly spreads.`],
        [4, R`Two pulses of heights $+5$ cm and $-2$ cm meet on a rope. State the displacement where they fully overlap.`, 4, R`The displacements add, so it is $5 - 2 = $ **+3 cm**.`]],
    ] },
  ] },
  { code: 'BIO120', name: 'Cells and Genetics', days: 56, topics: [
    ['Inside the cell', [
      s('The cell membrane', ['A membrane is two layers of phospholipids with their tails tucked inside, away from the water on either side.', 'Small uncharged molecules slip straight through. Ions and sugars need a protein to let them in.'], null, 'membrane', 'What can cross depends on size and charge.',
        [['Oxygen crosses a cell membrane freely, but sodium ions do not. Explain the difference.', 'Oxygen is **small and uncharged**, so it dissolves in the oily middle of the membrane. A sodium ion is **charged** and surrounded by water, so it needs a **channel or pump**.']],
        [['Which crosses a membrane without help?', 'Oxygen', 'Glucose', 'Sodium ions', 'It is small and uncharged.'], ['The middle of a membrane is', 'water-repelling', 'water-loving', 'made of sugar', 'The fatty tails point inwards.']]),
      s('Mitochondria and energy', ['Mitochondria turn the energy in food into ATP, which the cell spends on everything else.', 'Their folded inner membrane packs in more of the proteins that make ATP.'], R`\mathrm{C_6H_{12}O_6 + 6\,O_2 \to 6\,CO_2 + 6\,H_2O}`, 'mito', 'More folds, more surface, more ATP.',
        [['Muscle cells have many more mitochondria than skin cells. Suggest why.', 'Muscle cells use **far more energy** to contract, so they need more **ATP**, which mitochondria make.']],
        [['What do mitochondria make?', 'ATP', 'Glucose', 'Proteins', 'It is the cell’s energy currency.'], ['The inner membrane is folded to', 'fit in more surface', 'keep water out', 'store DNA', 'More surface holds more of the proteins that make ATP.']]),
      s('How enzymes work', ['An enzyme holds a molecule in a shape that makes a reaction easier. It lowers the energy needed to get started and is not used up.', 'Heat speeds enzymes up until they lose their shape. Then they stop.'], R`v = \frac{V_{\max}[S]}{K_m + [S]}`, 'enzyme', 'Enzymes change how fast, never how far.',
        [[R`An enzyme has $V_{\max} = 80$ units and $K_m = 5$ mM. Find its rate when $[S] = 15$ mM.`, R`$$v = \frac{80 \times 15}{5 + 15} = 60$$

The rate is **60 units**.`]],
        [['An enzyme speeds a reaction up by lowering', 'the activation energy', 'the temperature', 'the energy of the products', 'Less energy is needed to get started.'], [R`At $[S] = K_m$, the rate is`, R`half of $V_{\max}$`, R`$V_{\max}$`, 'zero', R`$v = V_{\max}K_m/(2K_m)$.`]]),
    ]],
    ['Genes', [
      s('The structure of DNA', ['DNA is two strands wound round each other. A always pairs with T, and C with G.', 'Because each strand fixes the other, a cell can copy DNA by unzipping it.'], R`\%A = \%T, \qquad \%C = \%G`, 'dna', 'Each strand is a template for the other.',
        [['A sample of DNA is 30% adenine. Find the percentage of each other base.', 'A pairs with T, so T is **30%**. The remaining 40% is shared equally: C is **20%** and G is **20%**.']],
        [['Which base pairs with cytosine?', 'Guanine', 'Adenine', 'Thymine', 'C pairs with G through three hydrogen bonds.'], ['If one strand reads ATC, the other reads', 'TAG', 'ATC', 'GCA', 'A pairs with T, and C with G.']]),
      s('From gene to protein', ['A gene is copied into messenger RNA, which leaves the nucleus. A ribosome reads it three bases at a time.', 'Each group of three, a codon, stands for one amino acid.'], R`4^3 = 64 \text{ codons}`, 'dna', 'DNA to RNA to protein.',
        [['A protein has 150 amino acids. Find the fewest bases its coding sequence can have, counting the stop codon.', R`Each amino acid needs 3 bases, and so does the stop codon: $3 \times 151 = $ **453 bases**.`]],
        [['How many bases make a codon?', 'Three', 'Two', 'Four', 'Two would give only 16 combinations, too few for 20 amino acids.'], ['Where is protein made?', 'At a ribosome', 'In the nucleus', 'In the membrane', 'The messenger RNA travels out to it.']]),
      s('Inheritance', ['You carry two copies of most genes, one from each parent. A dominant version shows with one copy, and a recessive one needs two.', 'A Punnett square lists every way the copies can combine.'], R`Aa \times Aa \to 1\,AA : 2\,Aa : 1\,aa`, 'punnett', 'Two carriers have a one in four chance of an affected child.',
        [['Two parents both carry a recessive condition without having it. Find the chance that their first child has it, and the chance that neither of two children does.', R`Each child is $aa$ with probability **1/4**. Children are independent, so neither has it with probability $(3/4)^2 = $ **9/16**.`]],
        [['Two carriers of a recessive condition have a child. The chance it is affected is', '1/4', '1/2', '3/4', 'Only one of the four combinations has two recessive copies.'], ['A recessive trait shows when you have', 'two copies', 'one copy', 'none', 'One dominant copy hides it.']]),
    ]],
  ] },
  { code: 'ECO105', name: 'Markets and Choices', days: 63, topics: [
    ['How markets work', [
      s('Supply and demand', ['Buyers want more when the price is low. Sellers offer more when it is high. Where the two meet, everyone who wants to trade at that price can.', 'If the price is above that point there is a surplus, and it gets pushed down.'], R`Q_d(p^*) = Q_s(p^*)`, 'market', 'Price moves until buyers and sellers agree.',
        [[R`Demand is $Q = 100 - 2p$ and supply is $Q = 3p$. Find the equilibrium price and quantity.`, R`Set them equal: $100 - 2p = 3p$, so $p = 20$ and $Q = 60$. The market settles at a price of **20** and a quantity of **60**.`]],
        [['Coffee drinkers get richer. The demand curve for coffee', 'shifts right', 'shifts left', 'stays put', 'They want more coffee at every price.'], ['When the price is above equilibrium there is', 'a surplus', 'a shortage', 'neither', 'Sellers offer more than buyers want.']]),
      s('Elasticity', ['Elasticity measures how strongly people react to a price. Salt has few substitutes, so its demand hardly moves. One brand of crisps has many.', 'It decides whether raising a price brings in more money or less.'], R`\varepsilon = \frac{\%\,\Delta Q}{\%\,\Delta p}`, 'market', 'More substitutes, more elastic.',
        [['A cinema raises its price by 10% and sells 15% fewer tickets. Find the elasticity of demand, and say whether its revenue rises.', R`$\varepsilon = -15/10 = $ **−1.5**. Demand is elastic, so **revenue falls**: $1.10 \times 0.85 = 0.935$.`]],
        [['Which has the least elastic demand?', 'Salt', 'One brand of crisps', 'Cinema tickets', 'There is little else to use, and it costs little.'], ['Demand is elastic. Raising the price makes revenue', 'fall', 'rise', 'stay the same', 'The lost sales outweigh the higher price.']]),
      s('Opportunity cost', ['The cost of anything is what you give up to get it. An evening at work costs you the evening out.', 'People and countries do best at what they give up least to do.'], null, 'frontier', 'Count what you didn’t choose.',
        [['You turn down a job paying £80 to go to a free concert. Find the opportunity cost of the concert.', 'The ticket is free, but you gave up **£80** of pay, so that is what the concert cost you.']],
        [['The opportunity cost of studying tonight is', 'the best thing you gave up', 'everything you gave up', 'the price of your books', 'You could only have done one of the others.'], ['A point inside the production frontier is', 'wasteful', 'impossible', 'the best choice', 'You could make more of both.']]),
    ]],
    ['Strategy', [
      s('The prisoner’s dilemma', ['Two people would both do better by cooperating, yet each does better by not, whatever the other does.', 'So neither cooperates. Price wars and arms races look like this.'], null, 'punnett', 'What is best for each can be worst for both.',
        [['Two shops choose to keep prices high or cut them. Explain how both can end up cutting, even though both prefer high prices.', 'Whatever the other shop does, **cutting wins customers**, so cutting is each shop’s dominant strategy. Both cut, and **both earn less** than if they had held.']],
        [['A dominant strategy is one that is', 'best whatever the others do', 'best for everyone together', 'chosen by the leader', 'It does not depend on what the others choose.'], ['In the dilemma, both players end up', 'worse off than if they cooperated', 'as well off as possible', 'with different results', 'Each follows their own best choice.']]),
    ]],
  ] },
  { code: 'PSY110', name: 'Memory and Mind', days: 70, topics: [
    ['How memory works', [
      s('Short-term and long-term memory', ['Short-term memory holds a handful of things for a few seconds. Long-term memory has no known limit.', 'Grouping digits into chunks lets you hold more, because each chunk counts as one thing.'], null, 'store', 'Chunking makes more fit.',
        [['A friend can’t remember an 11 digit phone number. Suggest a way to help, and explain why it works.', 'Split it into **three or four groups**. Each group is held as **one chunk**, so it fits in short-term memory.']],
        [['Chunking helps because', 'each group counts as one thing', 'it slows forgetting', 'it skips short-term memory', 'The limit is on the number of chunks.'], ['About how long does short-term memory last without rehearsal?', 'Seconds', 'Hours', 'Days', 'Without rehearsal it fades in under a minute.']]),
      s('The forgetting curve', ['We forget fastest just after learning. A day later much is gone, and what is left fades slowly.', 'Every time you recall something, the curve flattens.'], R`R = e^{-t/S}`, 'forget', 'Going back to something just before it fades makes it last.',
        [[R`Using $R = e^{-t/S}$ with $S = 2$ days, find the share remembered after one day, and after $S$ doubles.`, R`After one day $R = e^{-0.5} \approx $ **61%**. With $S = 4$, $R = e^{-0.25} \approx $ **78%**.`]],
        [['When do we forget fastest?', 'Just after learning', 'After a week', 'At a steady rate', 'The curve is steepest at the start.'], ['Recalling something makes the curve', 'flatter', 'steeper', 'no different', 'Each recall strengthens the memory.']]),
      s('Spacing and testing', ['An hour spread over three days beats an hour in one go. Testing yourself beats reading it again.', 'Both feel harder, and that is why they work.'], null, 'forget', 'If it feels easy, it may not be sticking.',
        [['A student rereads their notes the night before an exam. Give two changes that would help, with a reason for each.', '**Spread the work out**, because spaced practice lasts longer. **Test yourself**, because pulling something from memory strengthens it more than reading it.']],
        [['Which helps most a week later?', 'Testing yourself', 'Reading it again', 'Highlighting', 'Recalling something strengthens it.'], ['Three spaced sessions beat one long one because', 'each recall strengthens the memory', 'they add up to more time', 'you get less bored', 'The total time is the same.']]),
    ]],
  ] },
];

const line = (d, extra = '') => `<path d="${d}" fill="none" stroke="#1d4e89" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const thin = (d) => `<path d="${d}" fill="none" stroke="#333" stroke-width="1.4"/>`;
const word = (x, y, t, a = 'middle') => `<text x="${x}" y="${y}" text-anchor="${a}" font-size="14" fill="#333">${t}</text>`;
const plot = (f, from = 40, to = 560, step = 4) => { let d = ''; for (let x = from; x <= to; x += step) d += `${d ? 'L' : 'M'}${x} ${f(x).toFixed(1)}`; return d; };
const wave = (y, a, w, p = 0) => plot((x) => y - a * Math.sin(((x - 40) / w) * 2 * Math.PI + p));
const RED = 'style="stroke:#b8432f"';
export const DIAGRAMS = {
  wave: thin('M40 100H570') + line(wave(100, 55, 200)) + thin('M90 30H290M90 24V36M290 24V36') + word(190, 22, 'wavelength') + thin('M490 100V45') + word(500, 76, 'amplitude', 'start'),
  spread: [40, 75, 110, 145].map((r) => `<circle cx="300" cy="100" r="${r}" fill="none" stroke="#1d4e89" stroke-width="${(5 - r / 40).toFixed(1)}"/>`).join('') + '<circle cx="300" cy="100" r="7" fill="#b8432f"/>',
  super: line(wave(50, 22, 180)) + line(wave(50, 22, 180, 0.5), RED) + line(wave(145, 43, 180, 0.25)) + word(300, 92, 'add up to'),
  slits: thin('M200 10V70M200 82V118M200 130V190M520 10V190') + [20, 40, 60, 80, 100, 120].map((r) => `<path d="M${200} ${76 - r}A${r} ${r} 0 0 1 200 ${76 + r}M200 ${124 - r}A${r} ${r} 0 0 1 200 ${124 + r}" fill="none" stroke="#1d4e89" stroke-width="1.4" opacity=".7"/>`).join('') + [20, 60, 100, 140, 180].map((y) => `<rect x="522" y="${y - 8}" width="12" height="16" fill="#b8432f"/>`).join('') + thin('M60 60H180M60 100H180M60 140H180'),
  standing: line(wave(100, 60, 340)) + line(wave(100, 60, 340, Math.PI), 'stroke-dasharray="4 8" opacity=".6"') + [40, 210, 380, 550].map((x) => `<circle cx="${x}" cy="100" r="6" fill="#b8432f"/>`).join('') + word(210, 130, 'node') + word(465, 28, 'antinode'),
  refract: '<rect x="60" y="100" width="480" height="90" fill="#cfe0ee"/>' + '<path d="M300 10V190" stroke="#333" stroke-width="1.4" stroke-dasharray="6 6"/>' + line('M200 15L300 100L346 188') + word(100, 40, 'air') + word(100, 160, 'glass'),
  tir: '<rect x="60" y="60" width="480" height="80" fill="#cfe0ee"/>' + line('M60 100L130 62L270 138L410 62L540 132') + word(300, 40, 'air') + word(300, 104, 'glass'),
  gap: thin('M280 10V80M280 120V190') + thin('M100 30V170M145 30V170M190 30V170M235 30V170') + [30, 65, 100, 135].map((r) => line(`M${280 + r * 0.35} ${100 - r * 0.62}A${r} ${r} 0 0 1 ${280 + r * 0.35} ${100 + r * 0.62}`)).join(''),
  membrane: Array.from({ length: 22 }, (_, i) => { const x = 60 + i * 23; return i > 9 && i < 13 ? '' : `<circle cx="${x}" cy="50" r="9" fill="#1d4e89"/><circle cx="${x}" cy="150" r="9" fill="#1d4e89"/>${thin(`M${x - 3} 59V96M${x + 3} 59V96M${x - 3} 141V104M${x + 3} 141V104`)}`; }).join('') + '<rect x="287" y="34" width="50" height="132" rx="20" fill="#d98c5f"/>' + word(312, 190, 'channel'),
  mito: '<ellipse cx="300" cy="100" rx="220" ry="84" fill="#f0d3c2" stroke="#b8432f" stroke-width="3"/>' + line('M110 100C110 50 150 40 170 60V130C175 145 190 145 195 130V50C200 35 220 35 225 50V135C230 150 250 150 255 135V45C260 30 280 30 285 45V140C290 155 310 155 315 140V45C320 30 340 30 345 45V135C350 150 370 150 375 135V50C380 35 400 35 405 50V130C410 145 430 145 435 130V60C450 40 490 50 490 100', RED),
  enzyme: thin('M60 180H550M60 180V15') + line('M70 120C160 120 180 20 260 20S360 160 540 160') + line('M70 120C160 120 180 80 260 80S360 160 540 160', RED) + word(262, 14, 'without', 'middle') + word(262, 72, 'with an enzyme') + word(300, 197, 'progress'),
  dna: line(wave(100, 60, 260)) + line(wave(100, 60, 260, Math.PI), RED) + Array.from({ length: 26 }, (_, i) => { const x = 50 + i * 20; const y = 60 * Math.sin(((x - 40) / 260) * 2 * Math.PI); return thin(`M${x} ${100 - y}V${100 + y}`); }).join(''),
  punnett: '<rect x="220" y="40" width="150" height="150" fill="#eef3f8"/>' + thin('M220 40H370V190H220ZM295 40V190M220 115H370') + word(257, 30, 'A') + word(332, 30, 'a') + word(200, 82, 'A') + word(200, 158, 'a') + word(257, 82, 'AA') + word(332, 82, 'Aa') + word(257, 158, 'Aa') + word(332, 158, 'aa'),
  market: thin('M100 185H520M100 185V10') + line('M130 25L480 170') + line('M130 170L480 25', RED) + '<circle cx="305" cy="97.500" r="7" fill="#333"/>' + word(500, 172, 'demand', 'start') + word(500, 30, 'supply', 'start') + word(88, 16, 'price', 'end') + word(520, 200, 'quantity'),
  frontier: thin('M160 185H480M160 185V10') + line('M160 30C330 30 440 90 440 185') + '<circle cx="355" cy="77" r="7" fill="#b8432f"/><circle cx="250" cy="130" r="7" fill="#333"/>' + word(372, 70, 'as good as it gets', 'start') + word(262, 150, 'could do better', 'start'),
  store: ['Senses', 'Short-term', 'Long-term'].map((t, i) => `<rect x="${50 + i * 180}" y="65" width="140" height="70" rx="14" fill="#dfe9f2" stroke="#1d4e89" stroke-width="2"/>${word(120 + i * 180, 105, t)}`).join('') + thin('M190 100H228M222 94L228 100L222 106M370 100H408M402 94L408 100L402 106'),
  forget: thin('M80 185H550M80 185V10') + line(plot((x) => 185 - 165 * Math.exp(-(x - 80) / 90), 80, 540)) + line(plot((x) => 185 - 165 * Math.exp(-(x - 200) / 260), 200, 540), RED) + thin('M200 22V140') + word(210, 18, 'after recalling it', 'start') + word(90, 8, 'remembered', 'start') + word(545, 200, 'days'),
};
