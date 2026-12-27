'use strict';

function mc(id, prompt, choices, answerIndex, explanation) {
  return { id, type: 'multiple_choice', prompt, choices, answerIndex, explanation };
}

function short(id, prompt, accepted, explanation) {
  return { id, type: 'short_answer', prompt, accepted, explanation };
}

function topic(id, title, questions) {
  return { id, title, questions };
}

module.exports = [
  {
    id: 'biology',
    title: 'Biology',
    topics: [
      topic('biology-cell', 'The Cell', [
        mc('q1', 'Which organelle produces most of the ATP in a eukaryotic cell?', ['Nucleus', 'Mitochondrion', 'Golgi apparatus', 'Lysosome'], 1, 'Mitochondria carry out oxidative phosphorylation.'),
        mc('q2', 'Which feature is typical of prokaryotic cells?', ['Membrane-bound nucleus', 'Mitochondria', 'Circular DNA in the nucleoid', 'Linear chromosomes with histones'], 2, 'Prokaryotes keep a circular chromosome in the nucleoid.'),
        short('q3', 'What is the basic unit of life?', ['cell', 'the cell'], 'Cell theory treats the cell as the basic unit of life.'),
      ]),
      topic('biology-reproduction', 'Reproduction', [
        mc('q1', 'Which process produces genetically identical daughter cells?', ['Meiosis', 'Mitosis', 'Crossing over', 'Independent assortment'], 1, 'Mitosis preserves chromosome number and genetic identity.'),
        mc('q2', 'When does crossing over occur?', ['Prophase I', 'Metaphase II', 'Anaphase of mitosis', 'Cytokinesis'], 0, 'Homologous chromosomes exchange segments in prophase I.'),
        short('q3', 'How many chromosomes are in a human gamete?', ['23', 'twenty-three'], 'Human gametes are haploid and contain 23 chromosomes.'),
      ]),
      topic('biology-embryogenesis', 'Embryogenesis and Development', [
        mc('q1', 'What is the hollow ball of cells that implants in the uterus?', ['Zygote', 'Morula', 'Blastocyst', 'Gastrula'], 2, 'The blastocyst implants and contains the inner cell mass.'),
        mc('q2', 'Which germ layer forms the nervous system?', ['Endoderm', 'Mesoderm', 'Ectoderm', 'Trophoblast'], 2, 'Ectoderm gives rise to the nervous system and epidermis.'),
        short('q3', 'What process forms the three germ layers?', ['gastrulation'], 'Gastrulation produces ectoderm, mesoderm, and endoderm.'),
      ]),
      topic('biology-nervous', 'The Nervous System', [
        mc('q1', 'Which ion enters the axon during the rising phase of an action potential?', ['K+', 'Na+', 'Cl-', 'Ca2+ only'], 1, 'Voltage-gated sodium channels open and Na+ rushes in.'),
        mc('q2', 'What is the gap between two neurons called?', ['Node of Ranvier', 'Synapse', 'Dendrite', 'Myelin sheath'], 1, 'Neurons communicate across a synapse.'),
        short('q3', 'Which nervous system division includes the brain and spinal cord?', ['central nervous system', 'cns', 'central'], 'The CNS is the brain and spinal cord.'),
        mc(
          'q4',
          'A sensory signal travels along this path. Which structure is the first relay after the receptor?\n\n```diagram\nflowchart LR\n  stimulus[Stimulus] --> receptor[Receptor]\n  receptor --> afferent[Afferent neuron]\n  afferent --> cns[CNS]\n```',
          ['CNS', 'Afferent neuron', 'Effector', 'Hormone'],
          1,
          'The receptor converts the stimulus, then the afferent neuron carries the signal toward the CNS.\n\n```diagram\nflowchart LR\n  stimulus[Stimulus] --> receptor[Receptor]\n  receptor --> afferent[Afferent neuron]\n  afferent --> cns[CNS]\n```',
        ),
      ]),
      topic('biology-endocrine', 'The Endocrine System', [
        mc('q1', 'Which gland is often called the master gland?', ['Thyroid', 'Adrenal', 'Pituitary', 'Pineal'], 2, 'The pituitary releases tropic hormones that control other glands.'),
        mc('q2', 'Which hormone lowers blood glucose?', ['Glucagon', 'Cortisol', 'Insulin', 'Epinephrine'], 2, 'Insulin promotes glucose uptake and storage.'),
        short('q3', 'Which organ produces insulin?', ['pancreas'], 'Pancreatic beta cells secrete insulin.'),
      ]),
      topic('biology-respiratory', 'The Respiratory System', [
        mc('q1', 'Where does most gas exchange occur?', ['Trachea', 'Bronchi', 'Alveoli', 'Pharynx'], 2, 'Alveoli provide the thin surface for O2 and CO2 exchange.'),
        mc('q2', 'What muscle is the main driver of quiet inhalation?', ['Rectus abdominis', 'Diaphragm', 'Internal intercostals', 'External oblique'], 1, 'The diaphragm contracts and increases thoracic volume.'),
        short('q3', 'What gas is exhaled in greater amount after cellular respiration?', ['carbon dioxide', 'co2'], 'Cells produce CO2, which is exhaled.'),
      ]),
      topic('biology-cardiovascular', 'The Cardiovascular System', [
        mc('q1', 'Which chamber pumps blood into the aorta?', ['Right atrium', 'Right ventricle', 'Left atrium', 'Left ventricle'], 3, 'The left ventricle ejects blood into the systemic circuit.'),
        mc('q2', 'Which vessels carry blood away from the heart?', ['Veins', 'Arteries', 'Venules', 'Capillary beds only'], 1, 'Arteries carry blood away from the heart.'),
        short('q3', 'What is the pacemaker of the heart?', ['sa node', 'sinoatrial node', 'sinoatrial'], 'The SA node initiates the heartbeat.'),
      ]),
      topic('biology-immune', 'The Immune System', [
        mc('q1', 'Which cells produce antibodies?', ['T cells', 'B cells', 'Neutrophils', 'Erythrocytes'], 1, 'Plasma cells derived from B cells secrete antibodies.'),
        mc('q2', 'What is the first line of defense against pathogens?', ['Antibodies', 'Skin and mucous membranes', 'Memory B cells', 'Complement only'], 1, 'Barriers such as skin block many pathogens.'),
        short('q3', 'Which white blood cell type includes B cells and T cells?', ['lymphocyte', 'lymphocytes'], 'Lymphocytes mediate adaptive immunity.'),
      ]),
      topic('biology-digestive', 'The Digestive System', [
        mc('q1', 'Where does protein digestion begin?', ['Mouth', 'Stomach', 'Small intestine', 'Large intestine'], 1, 'Pepsin in the stomach begins protein digestion.'),
        mc('q2', 'Which organ produces bile?', ['Gallbladder', 'Pancreas', 'Liver', 'Stomach'], 2, 'The liver makes bile; the gallbladder stores it.'),
        short('q3', 'Which organ absorbs most nutrients?', ['small intestine', 'the small intestine'], 'Most nutrient absorption occurs in the small intestine.'),
      ]),
      topic('biology-homeostasis', 'Homeostasis', [
        mc('q1', 'Which organ is the main regulator of blood osmolarity?', ['Heart', 'Kidney', 'Lung', 'Spleen'], 1, 'Kidneys adjust water and solute excretion.'),
        mc('q2', 'What kind of feedback reverses a change and restores a set point?', ['Positive feedback', 'Negative feedback', 'Feedforward only', 'Open loop'], 1, 'Negative feedback opposes the original change.'),
        short('q3', 'What hormone increases water reabsorption in the collecting duct?', ['adh', 'vasopressin', 'antidiuretic hormone'], 'ADH inserts aquaporins and conserves water.'),
      ]),
      topic('biology-musculoskeletal', 'The Musculoskeletal System', [
        mc('q1', 'Which protein filaments slide during muscle contraction?', ['Actin and myosin', 'Collagen and elastin', 'Keratin and tubulin', 'Fibrin and thrombin'], 0, 'The sliding filament model uses actin and myosin.'),
        mc('q2', 'What ion is released from the sarcoplasmic reticulum to start contraction?', ['Na+', 'K+', 'Ca2+', 'Cl-'], 2, 'Calcium binds troponin and exposes myosin-binding sites.'),
        short('q3', 'What tissue connects muscle to bone?', ['tendon', 'tendons'], 'Tendons attach muscle to bone.'),
      ]),
      topic('biology-genetics', 'Genetics and Evolution', [
        mc('q1', 'If both parents are heterozygous for a recessive trait, what fraction of offspring are expected to show the recessive phenotype?', ['1/2', '1/4', '3/4', '1'], 1, 'A Punnett square gives 1/4 homozygous recessive.'),
        mc('q2', 'What is a change in allele frequency due to chance called?', ['Gene flow', 'Genetic drift', 'Natural selection', 'Mutation pressure only'], 1, 'Genetic drift is random change in allele frequency.'),
        short('q3', 'What molecule carries genetic information in most organisms?', ['dna', 'deoxyribonucleic acid'], 'DNA stores genetic information.'),
      ]),
    ],
  },
  {
    id: 'biochemistry',
    title: 'Biochemistry',
    topics: [
      topic('biochem-amino-acids', 'Amino Acids, Peptides, and Proteins', [
        mc('q1', 'Which amino acid has a sulfur atom in its side chain?', ['Serine', 'Cysteine', 'Threonine', 'Asparagine'], 1, 'Cysteine contains a thiol group.'),
        mc('q2', 'What bond links amino acids in a protein?', ['Glycosidic bond', 'Peptide bond', 'Phosphodiester bond', 'Ester bond'], 1, 'Peptide bonds join the carboxyl and amino groups of adjacent residues.'),
        short('q3', 'How many standard amino acids are encoded by the genetic code?', ['20', 'twenty'], 'Twenty standard amino acids are encoded.'),
      ]),
      topic('biochem-enzymes', 'Enzymes', [
        mc('q1', 'What does an enzyme change in a reaction?', ['Equilibrium constant', 'Activation energy', 'Free energy of products only', 'Temperature'], 1, 'Enzymes lower activation energy without changing equilibrium.'),
        mc('q2', 'Which inhibitor binds at a site other than the active site?', ['Competitive inhibitor', 'Noncompetitive inhibitor', 'Substrate analog', 'Product only'], 1, 'Noncompetitive inhibitors bind an allosteric site.'),
        short('q3', 'What is the substrate concentration at half Vmax called?', ['km', 'michaelis constant', 'michaelis-menten constant'], 'Km is the substrate concentration at half Vmax.'),
      ]),
      topic('biochem-protein-analysis', 'Nonenzymatic Protein Function and Protein Analysis', [
        mc('q1', 'Which protein carries oxygen in blood?', ['Myosin', 'Hemoglobin', 'Collagen', 'Keratin'], 1, 'Hemoglobin transports oxygen in erythrocytes.'),
        mc('q2', 'Which technique separates proteins mainly by size?', ['SDS-PAGE', 'Isoelectric focusing only', 'ELISA', 'Western blot blocking'], 0, 'SDS-PAGE separates denatured proteins by molecular weight.'),
        short('q3', 'What fibrous protein is abundant in tendons?', ['collagen'], 'Collagen provides tensile strength in connective tissue.'),
      ]),
      topic('biochem-carbohydrates', 'Carbohydrate Structure and Function', [
        mc('q1', 'Which sugar is a common monosaccharide in human blood?', ['Sucrose', 'Lactose', 'Glucose', 'Maltose'], 2, 'Blood sugar is mainly glucose.'),
        mc('q2', 'What bond joins two monosaccharides?', ['Peptide bond', 'Glycosidic bond', 'Phosphodiester bond', 'Hydrogen bond only'], 1, 'Glycosidic bonds link sugars.'),
        short('q3', 'What storage polysaccharide is used by animals?', ['glycogen'], 'Animals store glucose as glycogen.'),
      ]),
      topic('biochem-lipids', 'Lipid Structure and Function', [
        mc('q1', 'What is the main structural lipid of cell membranes?', ['Triacylglycerol', 'Phospholipid', 'Cholesterol ester only', 'Wax'], 1, 'Phospholipids form the bilayer.'),
        mc('q2', 'Which lipid is a precursor of steroid hormones?', ['Cholesterol', 'Palmitate', 'Sphingomyelin', 'Vitamin C'], 0, 'Steroid hormones are derived from cholesterol.'),
        short('q3', 'Are saturated fatty acids more or less fluid than unsaturated fatty acids in a membrane?', ['less', 'less fluid'], 'Saturated chains pack tightly and reduce fluidity.'),
      ]),
      topic('biochem-dna', 'DNA and Biotechnology', [
        mc('q1', 'Which bases pair in DNA?', ['A with C, G with T', 'A with T, G with C', 'A with G, C with T', 'A with U, G with C'], 1, 'DNA base pairing is A-T and G-C.'),
        mc('q2', 'Which enzyme synthesizes a DNA strand from a template?', ['RNA polymerase', 'DNA polymerase', 'Ligase only', 'Helicase'], 1, 'DNA polymerase adds nucleotides to a growing strand.'),
        short('q3', 'What technique copies a DNA segment through repeated heating and cooling cycles?', ['pcr', 'polymerase chain reaction'], 'PCR amplifies DNA in cycles.'),
      ]),
      topic('biochem-rna', 'RNA and the Genetic Code', [
        mc('q1', 'Which RNA carries amino acids to the ribosome?', ['mRNA', 'tRNA', 'rRNA', 'snRNA'], 1, 'tRNA brings amino acids during translation.'),
        mc('q2', 'What is a three-base RNA unit called?', ['Exon', 'Codon', 'Intron', 'Operon'], 1, 'A codon is three nucleotides that specify an amino acid or stop.'),
        short('q3', 'Which base replaces thymine in RNA?', ['uracil', 'u'], 'RNA uses uracil instead of thymine.'),
      ]),
      topic('biochem-membranes', 'Biological Membranes', [
        mc('q1', 'What model describes membrane structure?', ['Lock and key', 'Fluid mosaic', 'Induced fit only', 'Central dogma'], 1, 'The fluid mosaic model describes lipids and proteins in motion.'),
        mc('q2', 'Which transport requires ATP and moves solute against its gradient?', ['Simple diffusion', 'Facilitated diffusion', 'Primary active transport', 'Osmosis'], 2, 'Primary active transport uses ATP directly.'),
        short('q3', 'What molecule makes up most of the membrane bilayer?', ['phospholipid', 'phospholipids'], 'Phospholipids form the bilayer.'),
      ]),
      topic('biochem-glycolysis', 'Carbohydrate Metabolism I', [
        mc('q1', 'Where does glycolysis occur?', ['Mitochondrial matrix', 'Cytosol', 'Nucleus', 'Lysosome'], 1, 'Glycolysis takes place in the cytosol.'),
        mc('q2', 'What is the net ATP yield of glycolysis per glucose?', ['1', '2', '4', '36'], 1, 'Glycolysis uses 2 ATP and produces 4, for a net of 2.'),
        short('q3', 'What three-carbon product of glycolysis enters fermentation or pyruvate oxidation?', ['pyruvate', 'pyruvic acid'], 'Glycolysis ends with pyruvate.'),
      ]),
      topic('biochem-respiration', 'Carbohydrate Metabolism II: Aerobic Respiration', [
        mc('q1', 'Where does the citric acid cycle occur?', ['Cytosol', 'Mitochondrial matrix', 'Inner membrane space only', 'Nucleus'], 1, 'The citric acid cycle runs in the mitochondrial matrix.'),
        mc('q2', 'What is the final electron acceptor in the electron transport chain?', ['NAD+', 'Oxygen', 'FAD', 'Water'], 1, 'Oxygen accepts electrons and forms water.'),
        short('q3', 'What molecule donates the acetyl group to the citric acid cycle?', ['acetyl-coa', 'acetyl coa', 'acetylcoa'], 'Acetyl-CoA enters the citric acid cycle.'),
      ]),
      topic('biochem-lipid-aa-metabolism', 'Lipid and Amino Acid Metabolism', [
        mc('q1', 'What process breaks fatty acids into acetyl-CoA?', ['Glycolysis', 'Beta oxidation', 'Gluconeogenesis', 'Transamination only'], 1, 'Beta oxidation shortens fatty acids by two carbons at a time.'),
        mc('q2', 'What toxic product is formed when amino groups are removed from amino acids?', ['Urea precursor ammonia', 'Glucose', 'Ketone only', 'Glycogen'], 0, 'Amino acid breakdown releases ammonia, which is converted to urea.'),
        short('q3', 'In which organ is urea mainly produced?', ['liver'], 'The urea cycle occurs in the liver.'),
      ]),
      topic('biochem-bioenergetics', 'Bioenergetics and Regulation of Metabolism', [
        mc('q1', 'Which molecule is the main energy currency of the cell?', ['NADH', 'ATP', 'FADH2', 'GTP only'], 1, 'ATP hydrolysis drives many cellular processes.'),
        mc('q2', 'A reaction with negative delta G is:', ['Always slow', 'Spontaneous', 'At equilibrium', 'Endergonic'], 1, 'Negative free-energy change means the reaction is spontaneous.'),
        short('q3', 'What does a catalyst change: equilibrium or rate?', ['rate'], 'Catalysts change rate, not equilibrium.'),
      ]),
    ],
  },
  {
    id: 'general-chemistry',
    title: 'General Chemistry',
    topics: [
      topic('gchem-atomic', 'Atomic Structure', [
        mc('q1', 'What does the atomic number equal?', ['Neutrons', 'Protons', 'Protons plus neutrons', 'Electrons plus neutrons'], 1, 'Atomic number is the number of protons.'),
        mc('q2', 'Which particles have nearly the same mass?', ['Proton and electron', 'Proton and neutron', 'Electron and neutron', 'Photon and electron'], 1, 'Protons and neutrons each have a mass near 1 amu.'),
        short('q3', 'What is the charge of an electron?', ['-1', 'negative', 'negative one'], 'An electron has charge -1.'),
      ]),
      topic('gchem-periodic', 'The Periodic Table', [
        mc('q1', 'As you move left to right across a period, atomic radius generally:', ['Increases', 'Decreases', 'Stays the same', 'Doubles'], 1, 'Increasing nuclear charge pulls electrons closer.'),
        mc('q2', 'Which group contains the noble gases?', ['1', '2', '17', '18'], 3, 'Noble gases are in group 18.'),
        short('q3', 'What is the name for elements in group 17?', ['halogens', 'halogen'], 'Group 17 elements are halogens.'),
      ]),
      topic('gchem-bonding', 'Bonding and Chemical Interactions', [
        mc('q1', 'What kind of bond forms when electrons are shared?', ['Ionic', 'Covalent', 'Metallic only', 'Hydrogen only'], 1, 'Covalent bonds share electrons.'),
        mc('q2', 'Which interaction is strongest between water molecules?', ['London dispersion only', 'Hydrogen bonding', 'Ionic bonding', 'Covalent network'], 1, 'Water molecules hydrogen-bond with one another.'),
        short('q3', 'What type of bond forms between a metal and a nonmetal through electron transfer?', ['ionic', 'ionic bond'], 'Ionic bonds form by electron transfer.'),
      ]),
      topic('gchem-stoich', 'Compounds and Stoichiometry', [
        mc('q1', 'How many particles are in one mole?', ['6.02 x 10^23', '3.00 x 10^8', '1.60 x 10^-19', '9.81'], 0, 'Avogadro\'s number is about 6.02 x 10^23.'),
        mc('q2', 'What is the molar mass of water, H2O?', ['16 g/mol', '18 g/mol', '20 g/mol', '2 g/mol'], 1, 'Water is about 18 g/mol.'),
        short('q3', 'What unit is used for the amount of substance?', ['mole', 'mol'], 'Amount of substance is measured in moles.'),
      ]),
      topic('gchem-kinetics', 'Chemical Kinetics', [
        mc('q1', 'What does a catalyst do to a reaction?', ['Raises activation energy', 'Lowers activation energy', 'Changes equilibrium constant', 'Stops the reverse reaction'], 1, 'Catalysts lower activation energy.'),
        mc('q2', 'If temperature increases, reaction rate usually:', ['Decreases', 'Increases', 'Becomes zero', 'Equals the equilibrium constant'], 1, 'Higher temperature increases collision energy and rate.'),
        short('q3', 'What is the slowest step in a mechanism called?', ['rate-determining step', 'rate determining step', 'rds'], 'The rate-determining step limits the overall rate.'),
      ]),
      topic('gchem-equilibrium', 'Equilibrium', [
        mc('q1', 'At equilibrium, forward and reverse rates are:', ['Zero', 'Equal', 'Unrelated', 'Infinite'], 1, 'Equilibrium means equal forward and reverse rates.'),
        mc('q2', 'If K is much greater than 1, the equilibrium favors:', ['Reactants', 'Products', 'Neither', 'Only catalyst'], 1, 'Large K means products predominate.'),
        short('q3', 'What principle predicts the shift when a system at equilibrium is disturbed?', ['le chatelier', 'le chatelier\'s principle', 'le chateliers principle'], 'Le Chatelier\'s principle predicts the shift.'),
      ]),
      topic('gchem-thermo', 'Thermochemistry', [
        mc('q1', 'An exothermic reaction:', ['Absorbs heat', 'Releases heat', 'Has positive delta H', 'Cannot occur'], 1, 'Exothermic reactions release heat and have negative delta H.'),
        mc('q2', 'Which state function depends only on the initial and final states?', ['Heat', 'Work', 'Enthalpy', 'Path length'], 2, 'Enthalpy is a state function.'),
        short('q3', 'What is the SI unit of energy?', ['joule', 'j', 'joules'], 'Energy is measured in joules.'),
      ]),
      topic('gchem-gases', 'The Gas Phase', [
        mc('q1', 'At constant temperature, if volume decreases, pressure of an ideal gas:', ['Decreases', 'Increases', 'Stays the same', 'Becomes zero'], 1, 'Boyle\'s law: pressure and volume are inversely related.'),
        mc('q2', 'Which assumption is part of ideal gas behavior?', ['Gas particles have large volume', 'There are no intermolecular attractions', 'Collisions are inelastic', 'Temperature is always 0 C'], 1, 'Ideal gases have negligible attractions and particle volume.'),
        short('q3', 'What is standard temperature in Celsius for STP often taken as?', ['0', '0 c', '0c'], 'STP temperature is often 0 degrees Celsius.'),
      ]),
      topic('gchem-solutions', 'Solutions', [
        mc('q1', 'Molarity is:', ['Moles of solute per liter of solution', 'Moles of solute per kilogram of solvent', 'Grams of solute per liter', 'Moles of solvent per liter'], 0, 'Molarity is mol/L of solution.'),
        mc('q2', 'A saturated solution:', ['Contains no solute', 'Contains the maximum dissolved solute at that temperature', 'Is always dilute', 'Cannot be aqueous'], 1, 'A saturated solution holds the equilibrium amount of solute.'),
        short('q3', 'What is the solvent in an aqueous solution?', ['water'], 'Aqueous means the solvent is water.'),
      ]),
      topic('gchem-acids', 'Acids and Bases', [
        mc('q1', 'A Brønsted-Lowry acid:', ['Accepts a proton', 'Donates a proton', 'Donates an electron pair', 'Accepts OH- only'], 1, 'Brønsted-Lowry acids donate protons.'),
        mc('q2', 'A solution with pH 3 is:', ['Neutral', 'Acidic', 'Basic', 'A buffer only'], 1, 'pH below 7 is acidic.'),
        short('q3', 'What is the pH of a neutral aqueous solution at 25 C?', ['7', 'seven'], 'Neutral water has pH 7 at 25 C.'),
      ]),
      topic('gchem-redox', 'Oxidation–Reduction Reactions', [
        mc('q1', 'Oxidation is:', ['Gain of electrons', 'Loss of electrons', 'Gain of protons', 'Loss of neutrons'], 1, 'Oxidation is loss of electrons.'),
        mc('q2', 'The oxidizing agent:', ['Is oxidized', 'Is reduced', 'Never changes', 'Is always a metal'], 1, 'The oxidizing agent accepts electrons and is reduced.'),
        short('q3', 'What is reduction: gain or loss of electrons?', ['gain', 'gain of electrons'], 'Reduction is gain of electrons.'),
      ]),
      topic('gchem-electrochem', 'Electrochemistry', [
        mc('q1', 'In a galvanic cell, oxidation occurs at the:', ['Cathode', 'Anode', 'Salt bridge', 'Wire only'], 1, 'Oxidation occurs at the anode.'),
        mc('q2', 'A positive cell potential means the redox reaction is:', ['Nonspontaneous', 'Spontaneous', 'At equilibrium', 'Impossible'], 1, 'Positive Ecell corresponds to a spontaneous cell reaction.'),
        short('q3', 'Which electrode is the site of reduction?', ['cathode'], 'Reduction occurs at the cathode.'),
      ]),
    ],
  },
  {
    id: 'organic-chemistry',
    title: 'Organic Chemistry',
    topics: [
      topic('ochem-nomenclature', 'Nomenclature', [
        mc('q1', 'What is the parent name for a two-carbon alkane?', ['Methane', 'Ethane', 'Propane', 'Butane'], 1, 'Ethane has two carbons.'),
        mc('q2', 'The suffix -ol indicates which functional group?', ['Ketone', 'Alcohol', 'Amine', 'Alkene'], 1, 'Alcohols use the -ol suffix.'),
        short('q3', 'What is the IUPAC name of CH4?', ['methane'], 'CH4 is methane.'),
      ]),
      topic('ochem-isomers', 'Isomers', [
        mc('q1', 'Constitutional isomers have the same:', ['Connectivity', 'Molecular formula', 'Functional group always', 'Melting point'], 1, 'Constitutional isomers share a molecular formula but differ in connectivity.'),
        mc('q2', 'Enantiomers are:', ['Superimposable mirror images', 'Nonsuperimposable mirror images', 'Identical conformers', 'Always meso'], 1, 'Enantiomers are nonsuperimposable mirror images.'),
        short('q3', 'What term describes stereoisomers that are not mirror images?', ['diastereomers', 'diastereomer'], 'Diastereomers are stereoisomers that are not enantiomers.'),
      ]),
      topic('ochem-bonding', 'Bonding', [
        mc('q1', 'A carbon-carbon double bond contains:', ['Two sigma bonds', 'One sigma and one pi bond', 'Two pi bonds', 'Three sigma bonds'], 1, 'A double bond is one sigma plus one pi bond.'),
        mc('q2', 'What hybridization is typical of carbon in methane?', ['sp', 'sp2', 'sp3', 'sp3d'], 2, 'Methane carbon is sp3 hybridized.'),
        short('q3', 'How many sigma bonds does ethene have around each carbon-carbon connection, counting the C-C sigma bond itself?', ['1', 'one'], 'The C=C bond contains one sigma bond.'),
      ]),
      topic('ochem-reactions', 'Analyzing Organic Reactions', [
        mc('q1', 'A nucleophile is:', ['Electron poor', 'Electron rich', 'Always positively charged', 'A proton donor only'], 1, 'Nucleophiles donate electron density.'),
        mc('q2', 'SN2 reactions are favored at:', ['Tertiary carbons', 'Methyl or primary carbons', 'Aromatic rings only', 'Carbonyls only'], 1, 'SN2 is fastest at unhindered carbons.'),
        short('q3', 'What species accepts an electron pair?', ['electrophile', 'electrophiles'], 'Electrophiles accept electron pairs.'),
      ]),
      topic('ochem-alcohols', 'Alcohols', [
        mc('q1', 'Primary alcohols can be oxidized to:', ['Alkanes only', 'Aldehydes and carboxylic acids', 'Ethers only', 'Amines'], 1, 'Primary alcohols oxidize to aldehydes and then carboxylic acids.'),
        mc('q2', 'Which reagent commonly oxidizes a secondary alcohol to a ketone?', ['NaBH4', 'PCC or similar oxidant', 'H2/Pd', 'LiAlH4'], 1, 'Oxidants convert secondary alcohols to ketones.'),
        short('q3', 'What functional group is R-OH?', ['alcohol', 'hydroxyl'], 'Alcohols contain a hydroxyl group.'),
      ]),
      topic('ochem-carbonyl-1', 'Aldehydes and Ketones I', [
        mc('q1', 'The carbonyl carbon is:', ['Nucleophilic', 'Electrophilic', 'Nonpolar', 'Always negatively charged'], 1, 'The carbonyl carbon is electrophilic.'),
        mc('q2', 'Which compound is an aldehyde?', ['CH3COCH3', 'CH3CHO', 'CH3CH2OH', 'CH3COOH'], 1, 'CH3CHO is acetaldehyde.'),
        short('q3', 'What functional group do aldehydes and ketones share?', ['carbonyl', 'carbonyl group'], 'Both contain a carbonyl group.'),
      ]),
      topic('ochem-enolates', 'Aldehydes and Ketones II: Enolates', [
        mc('q1', 'An enolate is formed by removing a proton from:', ['The carbonyl oxygen only', 'An alpha carbon', 'A beta carbon only', 'A methyl far from the carbonyl'], 1, 'Alpha hydrogens are acidic enough to form enolates.'),
        mc('q2', 'The aldol reaction joins:', ['Two carbonyl compounds', 'An alkane and water', 'Two alcohols only', 'An amine and CO2'], 0, 'Aldol reactions couple carbonyl compounds through an enolate.'),
        short('q3', 'What tautomer of a ketone has a C=C and an OH?', ['enol'], 'The enol form has a hydroxyl on a double-bonded carbon.'),
      ]),
      topic('ochem-acids', 'Carboxylic Acids', [
        mc('q1', 'Carboxylic acids are more acidic than alcohols mainly because:', ['They have more carbons', 'The conjugate base is resonance stabilized', 'They are always aromatic', 'They cannot hydrogen bond'], 1, 'The carboxylate ion is resonance stabilized.'),
        mc('q2', 'What is the functional group of a carboxylic acid?', ['-CHO', '-COOH', '-OH only', '-NH2'], 1, 'Carboxylic acids contain -COOH.'),
        short('q3', 'What is the common name of ethanoic acid?', ['acetic acid', 'acetic'], 'Ethanoic acid is acetic acid.'),
      ]),
      topic('ochem-derivatives', 'Carboxylic Acid Derivatives', [
        mc('q1', 'Which derivative is generally most reactive toward nucleophilic acyl substitution?', ['Amide', 'Ester', 'Acid chloride', 'Carboxylate'], 2, 'Acid chlorides are highly reactive acyl compounds.'),
        mc('q2', 'Esters can be formed from a carboxylic acid and:', ['An alcohol', 'An alkane', 'A noble gas', 'NaCl only'], 0, 'Fischer esterification uses an alcohol and acid.'),
        short('q3', 'What derivative forms when a carboxylic acid reacts with ammonia or an amine?', ['amide', 'amides'], 'Amides form from carboxylic acids and amines.'),
      ]),
      topic('ochem-nitrogen', 'Nitrogen- and Phosphorus-Containing Compounds', [
        mc('q1', 'Amines are:', ['Acidic carbonyls', 'Basic nitrogen compounds', 'Always aromatic', 'Inert to acids'], 1, 'The nitrogen lone pair makes amines basic.'),
        mc('q2', 'Which molecule is an amide?', ['CH3NH2', 'CH3CONH2', 'CH3OH', 'CH3Cl'], 1, 'CH3CONH2 is acetamide.'),
        short('q3', 'What functional group is -NH2?', ['amine', 'amino', 'amino group'], 'A primary amine contains -NH2.'),
      ]),
      topic('ochem-spectroscopy', 'Spectroscopy', [
        mc('q1', 'IR spectroscopy is especially useful for identifying:', ['Molecular weight only', 'Functional groups', 'Exact stereochemistry always', 'Neutron count'], 1, 'IR absorptions correspond to functional-group vibrations.'),
        mc('q2', 'A carbonyl stretch in IR typically appears near:', ['1700 cm^-1', '3300 cm^-1 only for all carbonyls', '700 cm^-1', '4000 cm^-1'], 0, 'Carbonyl stretches commonly appear around 1700 cm^-1.'),
        short('q3', 'Which spectroscopy uses radio waves to probe nuclear spin?', ['nmr', 'nuclear magnetic resonance'], 'NMR uses radiofrequency radiation.'),
      ]),
      topic('ochem-separations', 'Separations and Purifications', [
        mc('q1', 'Distillation separates liquids mainly by:', ['Color', 'Boiling point', 'Density only', 'Optical activity'], 1, 'Distillation exploits boiling-point differences.'),
        mc('q2', 'In chromatography, the compound that travels farther usually interacts more with the:', ['Stationary phase', 'Mobile phase', 'Glass only', 'Air only'], 1, 'Greater mobility often means stronger interaction with the mobile phase or weaker retention.'),
        short('q3', 'What technique separates solids by dissolving the desired compound in a hot solvent and cooling?', ['recrystallization', 'recrystalization'], 'Recrystallization purifies solids.'),
      ]),
    ],
  },
  {
    id: 'physics',
    title: 'Physics and Math',
    topics: [
      topic('phys-kinematics', 'Kinematics and Dynamics', [
        mc('q1', 'Acceleration is the rate of change of:', ['Position', 'Velocity', 'Mass', 'Force only'], 1, 'Acceleration is delta v over delta t.'),
        mc('q2', 'Newton\'s second law is:', ['F = mv', 'F = ma', 'F = m/a', 'F = a/m'], 1, 'Net force equals mass times acceleration.'),
        short('q3', 'What is the SI unit of force?', ['newton', 'n'], 'Force is measured in newtons.'),
      ]),
      topic('phys-energy', 'Work and Energy', [
        mc('q1', 'Work by a constant force is:', ['F d cos theta', 'F / d', 'm g only', '1/2 k x'], 0, 'Work is F d cos theta.'),
        mc('q2', 'Kinetic energy equals:', ['mgh', '1/2 mv^2', 'mv', 'kx'], 1, 'Translational kinetic energy is 1/2 mv^2.'),
        short('q3', 'What is the SI unit of energy?', ['joule', 'j'], 'Energy is measured in joules.'),
      ]),
      topic('phys-thermo', 'Thermodynamics', [
        mc('q1', 'The first law of thermodynamics is a statement of:', ['Charge conservation', 'Energy conservation', 'Momentum only', 'Entropy decrease'], 1, 'The first law is energy conservation.'),
        mc('q2', 'Heat flows spontaneously from:', ['Cold to hot', 'Hot to cold', 'Low pressure to high pressure only', 'Nowhere'], 1, 'Heat flows from hotter to colder objects.'),
        short('q3', 'What temperature scale has absolute zero at 0?', ['kelvin', 'k'], 'The Kelvin scale starts at absolute zero.'),
      ]),
      topic('phys-fluids', 'Fluids', [
        mc('q1', 'Pressure in a static fluid increases with:', ['Decreasing depth', 'Increasing depth', 'Decreasing density only', 'Zero gravity only'], 1, 'Hydrostatic pressure increases with depth.'),
        mc('q2', 'Archimedes\' principle concerns:', ['Buoyant force', 'Magnetic force', 'Friction only', 'Surface tension only'], 0, 'Buoyant force equals the weight of displaced fluid.'),
        short('q3', 'What is the SI unit of pressure?', ['pascal', 'pa'], 'Pressure is measured in pascals.'),
      ]),
      topic('phys-em', 'Electrostatics and Magnetism', [
        mc('q1', 'Like charges:', ['Attract', 'Repel', 'Do not interact', 'Cancel mass'], 1, 'Like charges repel.'),
        mc('q2', 'The SI unit of charge is the:', ['Volt', 'Coulomb', 'Ohm', 'Tesla'], 1, 'Charge is measured in coulombs.'),
        short('q3', 'What particle carries negative elementary charge?', ['electron', 'electrons'], 'Electrons are negatively charged.'),
      ]),
      topic('phys-circuits', 'Circuits', [
        mc('q1', 'Ohm\'s law is:', ['V = IR', 'V = I/R', 'V = R/I', 'V = I + R'], 0, 'Voltage equals current times resistance.'),
        mc('q2', 'In a series circuit, current is:', ['Different in each resistor', 'The same through each resistor', 'Always zero', 'Equal to voltage'], 1, 'Series elements share the same current.'),
        short('q3', 'What is the SI unit of resistance?', ['ohm', 'ohms'], 'Resistance is measured in ohms.'),
      ]),
      topic('phys-waves', 'Waves and Sound', [
        mc('q1', 'Wave speed equals:', ['Frequency times wavelength', 'Frequency divided by wavelength', 'Wavelength only', 'Period only'], 0, 'v = f lambda.'),
        mc('q2', 'Sound cannot travel through:', ['Air', 'Water', 'Steel', 'Vacuum'], 3, 'Sound needs a medium.'),
        short('q3', 'What is the SI unit of frequency?', ['hertz', 'hz'], 'Frequency is measured in hertz.'),
      ]),
      topic('phys-optics', 'Light and Optics', [
        mc('q1', 'The law of reflection says the angle of incidence equals the:', ['Angle of refraction', 'Angle of reflection', 'Critical angle', 'Brewster angle always'], 1, 'Incident and reflected angles are equal.'),
        mc('q2', 'A converging lens is also called a:', ['Diverging lens', 'Convex lens', 'Plane mirror', 'Prism only'], 1, 'Convex lenses converge parallel rays.'),
        short('q3', 'What is the bending of light at a boundary called?', ['refraction'], 'Refraction is the bending of light.'),
      ]),
      topic('phys-nuclear', 'Atomic and Nuclear Phenomena', [
        mc('q1', 'Alpha decay emits:', ['An electron', 'A helium nucleus', 'A photon only', 'A neutron only'], 1, 'An alpha particle is a helium nucleus.'),
        mc('q2', 'The photoelectric effect supports the idea that light:', ['Is only a wave', 'Can behave as particles', 'Has no energy', 'Cannot eject electrons'], 1, 'Photoelectrons are explained by photon energy.'),
        short('q3', 'What particle has no charge in the nucleus?', ['neutron', 'neutrons'], 'Neutrons are neutral nucleons.'),
      ]),
      topic('phys-math', 'Mathematics', [
        mc('q1', 'The slope of a position-time graph is:', ['Acceleration', 'Velocity', 'Force', 'Mass'], 1, 'Slope of x vs t is velocity.'),
        mc('q2', 'log10(100) equals:', ['1', '2', '10', '100'], 1, '10^2 = 100.'),
        short('q3', 'What is the sine of 90 degrees?', ['1', 'one'], 'sin 90 degrees = 1.'),
      ]),
      topic('phys-research', 'Reasoning About the Design and Execution of Research', [
        mc('q1', 'The independent variable is the one that is:', ['Measured as the outcome', 'Manipulated by the researcher', 'Always random', 'Never controlled'], 1, 'Researchers change the independent variable.'),
        mc('q2', 'A control group is used to:', ['Increase bias', 'Provide a comparison', 'Remove all variables', 'Guarantee significance'], 1, 'Controls provide a baseline comparison.'),
        short('q3', 'What variable is measured as the outcome?', ['dependent variable', 'dependent'], 'The dependent variable is the measured outcome.'),
      ]),
      topic('phys-stats', 'Data-Based and Statistical Reasoning', [
        mc('q1', 'The mean is the:', ['Middle value', 'Average', 'Most common value', 'Range'], 1, 'The mean is the arithmetic average.'),
        mc('q2', 'A larger standard deviation means the data are:', ['Less spread out', 'More spread out', 'All identical', 'Always skewed'], 1, 'Standard deviation measures spread.'),
        short('q3', 'What is the middle value of an ordered data set called?', ['median'], 'The median is the middle value.'),
      ]),
    ],
  },
  {
    id: 'behavioral-sciences',
    title: 'Behavioral Sciences',
    topics: [
      topic('psych-biology', 'Biology and Behavior', [
        mc('q1', 'Which brain structure is most associated with fear processing?', ['Cerebellum', 'Amygdala', 'Occipital lobe', 'Medulla only'], 1, 'The amygdala is central to fear responses.'),
        mc('q2', 'Neurotransmitters are released into the:', ['Synapse', 'Bone marrow', 'Alveolus', 'Nephron'], 0, 'Chemical synapses use neurotransmitters.'),
        short('q3', 'Which nervous system division includes the brain?', ['central nervous system', 'cns', 'central'], 'The brain is part of the CNS.'),
      ]),
      topic('psych-sensation', 'Sensation and Perception', [
        mc('q1', 'The absolute threshold is the:', ['Smallest detectable stimulus intensity', 'Largest painless stimulus', 'Just noticeable difference only', 'Sensory adaptation rate'], 0, 'Absolute threshold is the minimum detectable intensity.'),
        mc('q2', 'Sensory adaptation means:', ['Increased sensitivity over time', 'Decreased response to a constant stimulus', 'Loss of all receptors', 'Improved memory'], 1, 'Receptors become less responsive to unchanging stimuli.'),
        short('q3', 'Which sense organ detects light?', ['eye', 'eyes', 'retina'], 'The eye, specifically the retina, detects light.'),
      ]),
      topic('psych-learning', 'Learning and Memory', [
        mc('q1', 'In classical conditioning, a neutral stimulus becomes a:', ['Unconditioned stimulus', 'Conditioned stimulus', 'Reinforcer', 'Punisher'], 1, 'The neutral stimulus becomes a conditioned stimulus.'),
        mc('q2', 'Working memory is best described as:', ['Permanent storage', 'Short-term holding and manipulation of information', 'Muscle memory only', 'Sensory transduction'], 1, 'Working memory holds and uses information briefly.'),
        short('q3', 'What type of reinforcement increases behavior by adding a pleasant stimulus?', ['positive reinforcement', 'positive'], 'Positive reinforcement adds a rewarding stimulus.'),
      ]),
      topic('psych-cognition', 'Cognition, Consciousness, and Language', [
        mc('q1', 'Broca\'s area is most associated with:', ['Speech production', 'Visual acuity', 'Balance', 'Hormone release'], 0, 'Broca\'s area supports speech production.'),
        mc('q2', 'Circadian rhythms are approximately:', ['12 hours', '24 hours', '7 days', '1 hour'], 1, 'Circadian cycles run about 24 hours.'),
        short('q3', 'Which brain area is strongly linked to language comprehension?', ['wernicke', 'wernickes area', 'wernicke\'s area'], 'Wernicke\'s area supports language comprehension.'),
      ]),
      topic('psych-motivation', 'Motivation, Emotion, and Stress', [
        mc('q1', 'Maslow\'s hierarchy places which needs at the base?', ['Esteem', 'Physiological', 'Self-actualization', 'Aesthetic'], 1, 'Physiological needs are the foundation.'),
        mc('q2', 'The general adaptation syndrome describes:', ['Language learning', 'The body\'s response to stress', 'Visual pathways', 'Memory encoding only'], 1, 'Selye\'s GAS is a stress response model.'),
        short('q3', 'Which hormone is commonly elevated during acute stress?', ['cortisol', 'adrenaline', 'epinephrine'], 'Stress commonly raises cortisol and epinephrine.'),
      ]),
      topic('psych-identity', 'Identity and Personality', [
        mc('q1', 'Freud\'s personality structure includes the id, ego, and:', ['Self', 'Superego', 'Persona', 'Trait'], 1, 'The superego is the moral component in Freud\'s model.'),
        mc('q2', 'The Big Five includes openness, conscientiousness, extraversion, agreeableness, and:', ['Neuroticism', 'Intelligence', 'Humor', 'Optimism only'], 0, 'Neuroticism is one of the Big Five traits.'),
        short('q3', 'What term describes a person\'s sense of who they are?', ['identity', 'self-concept', 'self concept'], 'Identity is a person\'s sense of self.'),
      ]),
      topic('psych-disorders', 'Psychological Disorders', [
        mc('q1', 'A disorder with persistent sadness and loss of interest is:', ['Mania only', 'Major depressive disorder', 'A phobia only', 'Narcolepsy'], 1, 'Depression involves persistent low mood and anhedonia.'),
        mc('q2', 'Hallucinations and delusions are common in:', ['Specific phobia', 'Schizophrenia', 'Insomnia only', 'Dyslexia'], 1, 'Schizophrenia can include hallucinations and delusions.'),
        short('q3', 'What manual is commonly used to classify mental disorders in the United States?', ['dsm', 'dsm-5', 'dsm 5'], 'The DSM is used for psychiatric diagnosis.'),
      ]),
      topic('psych-social-processes', 'Social Processes, Attitudes, and Behavior', [
        mc('q1', 'Cognitive dissonance is discomfort from:', ['Matching beliefs and actions', 'Conflicting beliefs or actions', 'High self-esteem', 'Social support'], 1, 'Dissonance arises from inconsistency.'),
        mc('q2', 'Conformity is changing behavior to match:', ['A personal goal only', 'A group', 'A random number', 'A reflex'], 1, 'Conformity aligns behavior with a group.'),
        short('q3', 'What is a learned predisposition to respond toward something called?', ['attitude', 'attitudes'], 'An attitude is an evaluative predisposition.'),
      ]),
      topic('psych-social-interaction', 'Social Interaction', [
        mc('q1', 'The bystander effect is:', ['More helping as group size grows', 'Less helping as group size grows', 'Helping only strangers', 'Helping only experts'], 1, 'People are less likely to help when others are present.'),
        mc('q2', 'Obedience studies by Milgram examined:', ['Memory capacity', 'Following authority', 'Visual illusions', 'Language acquisition'], 1, 'Milgram studied obedience to authority.'),
        short('q3', 'What term describes helping others with no expectation of reward?', ['altruism', 'altruistic'], 'Altruism is helping without expected personal gain.'),
      ]),
      topic('psych-social-thinking', 'Social Thinking', [
        mc('q1', 'The fundamental attribution error is overemphasizing:', ['Situational causes', 'Dispositional causes', 'Random chance', 'Group norms only'], 1, 'People often over-attribute others\' behavior to personality.'),
        mc('q2', 'A stereotype is:', ['A personalized observation', 'A generalized belief about a group', 'A scientific law', 'A reflex'], 1, 'Stereotypes are generalized group beliefs.'),
        short('q3', 'What is the tendency to seek information that confirms existing beliefs?', ['confirmation bias'], 'Confirmation bias favors confirming evidence.'),
      ]),
      topic('psych-demographics', 'Social Structure and Demographics', [
        mc('q1', 'Demography studies:', ['Individual neurons', 'Population structure and change', 'Chemical bonds', 'Planetary motion'], 1, 'Demography examines population patterns.'),
        mc('q2', 'Fertility rate refers to:', ['Deaths per year', 'Births in a population', 'Migration only', 'Marriage age only'], 1, 'Fertility measures births.'),
        short('q3', 'What term describes movement of people into a country?', ['immigration'], 'Immigration is movement into a country.'),
      ]),
      topic('psych-stratification', 'Social Stratification', [
        mc('q1', 'Social stratification refers to:', ['Random mixing of groups', 'Hierarchical ranking of groups', 'Equal outcomes for all', 'Genetic drift'], 1, 'Stratification is hierarchical social ranking.'),
        mc('q2', 'Socioeconomic status commonly includes income, education, and:', ['Eye color', 'Occupation', 'Blood type', 'Height only'], 1, 'SES typically includes occupation along with income and education.'),
        short('q3', 'What term describes movement between social classes?', ['social mobility', 'mobility'], 'Social mobility is movement between strata.'),
      ]),
    ],
  },
  {
    id: 'cars',
    title: 'CARS',
    topics: [
      topic('cars-about', 'About CARS', [
        mc('q1', 'CARS questions are answered mainly from:', ['Outside knowledge', 'The passage', 'The author\'s biography', 'Current events'], 1, 'CARS answers come from the passage.'),
        mc('q2', 'The best first goal when reading a CARS passage is to:', ['Memorize every date', 'Understand the author\'s argument', 'Skip to the questions', 'Count the paragraphs'], 1, 'CARS rewards understanding the argument.'),
        short('q3', 'Should CARS answers rely on outside knowledge or the passage?', ['passage', 'the passage'], 'CARS is passage-based.'),
      ]),
      topic('cars-tools', 'Using Your Test Day Tools', [
        mc('q1', 'Highlighting is most useful when it marks:', ['Every sentence', 'Key claims and turning points', 'Only unfamiliar words', 'The first line only'], 1, 'Mark claims and pivots, not the whole passage.'),
        mc('q2', 'If a question is taking too long, a good move is to:', ['Leave it blank forever', 'Make a best choice and return if time remains', 'Restart the passage', 'Change every previous answer'], 1, 'Protect overall timing, then return if you can.'),
        short('q3', 'What should you protect on test day besides accuracy?', ['time', 'timing', 'pacing'], 'Pacing matters as well as accuracy.'),
      ]),
      topic('cars-rhetoric', 'Rhetoric and Arguments', [
        mc('q1', 'The author\'s thesis is the:', ['First example', 'Main claim', 'Longest sentence', 'Footnote'], 1, 'The thesis is the central claim.'),
        mc('q2', 'A counterargument is:', ['Support for the thesis', 'An opposing view the author addresses', 'A definition', 'A statistic only'], 1, 'Authors often present and respond to opposing views.'),
        short('q3', 'What is the main claim of a passage called?', ['thesis', 'main claim', 'central claim'], 'The thesis is the main claim.'),
      ]),
      topic('cars-preview', 'Previewing the Passage', [
        mc('q1', 'Previewing is useful because it:', ['Replaces reading', 'Gives a map of structure and topic', 'Answers every question', 'Removes the need to read'], 1, 'A preview orients you before close reading.'),
        mc('q2', 'During a preview, look first at:', ['The answer key', 'Title, first lines, and paragraph shape', 'Only the last word', 'Question numbers only'], 1, 'Titles and openings reveal topic and structure.'),
        short('q3', 'Does previewing replace reading the passage?', ['no'], 'Previewing supports reading; it does not replace it.'),
      ]),
      topic('cars-reading', 'Reading the Passage', [
        mc('q1', 'While reading, track:', ['Only dates', 'Claims, evidence, and shifts in tone', 'Font changes', 'Word count'], 1, 'Follow the argument and tone changes.'),
        mc('q2', 'A contrast word such as "however" usually signals:', ['A list', 'A shift or qualification', 'The end of the passage', 'A definition'], 1, 'Contrast markers often change the argument\'s direction.'),
        short('q3', 'What should you follow while reading: isolated facts or the argument?', ['argument', 'the argument'], 'Follow the argument, not isolated facts.'),
      ]),
      topic('cars-distill', 'Distilling Passage Information', [
        mc('q1', 'A good paragraph note is:', ['A full copy of the paragraph', 'A short statement of the paragraph\'s job', 'A list of every noun', 'Blank'], 1, 'Notes should capture the paragraph\'s role.'),
        mc('q2', 'Distilling means:', ['Adding outside facts', 'Reducing the passage to its essential claims', 'Memorizing examples', 'Ignoring the thesis'], 1, 'Distill to the essential claims.'),
        short('q3', 'Should a paragraph note be longer or shorter than the paragraph?', ['shorter'], 'A useful note is shorter than the paragraph.'),
      ]),
      topic('cars-strategy', 'Applying the Kaplan Passage Strategy', [
        mc('q1', 'After reading, you should be able to state:', ['Every example', 'The author\'s main point in one sentence', 'The publisher', 'The word count'], 1, 'A one-sentence main point checks comprehension.'),
        mc('q2', 'If two answers are close, choose the one that:', ['Is more extreme', 'Fits the passage more closely', 'Uses bigger words', 'Is longer'], 1, 'The better answer stays closer to the passage.'),
        short('q3', 'Extreme answer choices are often right or wrong on CARS?', ['wrong'], 'Extreme choices are often wrong.'),
      ]),
      topic('cars-qa', 'Question and Answer Strategy', [
        mc('q1', 'Before looking at choices, it helps to:', ['Guess immediately', 'Know what the question is asking', 'Reread the whole passage twice', 'Skip the stem'], 1, 'Understand the question before evaluating choices.'),
        mc('q2', 'Wrong answers often:', ['Match the passage exactly', 'Distort or go beyond the passage', 'Are always the shortest', 'Repeat the thesis'], 1, 'Distractors distort or exceed the text.'),
        short('q3', 'Should you answer from memory of the passage or from a new outside idea?', ['passage', 'the passage', 'memory of the passage'], 'Stay with the passage.'),
      ]),
      topic('cars-foundations', 'Question Types I: Foundations of Comprehension Questions', [
        mc('q1', 'A foundations question usually asks you to:', ['Invent a new theory', 'Identify what the passage says', 'Ignore the author', 'Use outside expertise'], 1, 'Foundations questions stay close to the text.'),
        mc('q2', 'If a choice is true in the world but not supported by the passage, it is:', ['Correct', 'Incorrect', 'Always the best answer', 'A thesis'], 1, 'Unsupported outside truths are wrong on CARS.'),
        short('q3', 'Do foundations questions stay close to the passage?', ['yes'], 'Foundations questions stay close to the text.'),
      ]),
      topic('cars-within', 'Question Types II: Reasoning Within the Text Questions', [
        mc('q1', 'Reasoning-within-the-text questions often ask you to:', ['Recall a date from outside the passage', 'Connect ideas the passage presents', 'Ignore the author\'s logic', 'Count commas'], 1, 'These questions use relationships inside the passage.'),
        mc('q2', 'If the author says A causes B, a within-text inference can use:', ['A new cause not in the passage', 'That stated relationship', 'A personal opinion', 'A different passage'], 1, 'Use relationships the passage actually states.'),
        short('q3', 'Should within-text reasoning stay inside the passage?', ['yes'], 'Stay inside the passage\'s reasoning.'),
      ]),
      topic('cars-beyond', 'Question Types III: Reasoning Beyond the Text Questions', [
        mc('q1', 'Reasoning-beyond-the-text questions ask you to:', ['Ignore the passage', 'Apply the passage\'s ideas to a new situation', 'Use only outside knowledge', 'Change the thesis'], 1, 'Apply the passage to a new case without leaving its logic.'),
        mc('q2', 'A good beyond-text answer still must:', ['Contradict the author', 'Remain consistent with the passage', 'Be the most surprising', 'Use technical jargon'], 1, 'New applications must stay consistent with the passage.'),
        short('q3', 'Can a beyond-text answer contradict the passage and still be correct?', ['no'], 'The answer must remain consistent with the passage.'),
      ]),
      topic('cars-review', 'Effective Review of CARS', [
        mc('q1', 'When reviewing a missed question, first ask:', ['Whether the topic was familiar', 'Why the passage supports the right answer', 'Whether the font was small', 'Whether the timer was visible'], 1, 'Review should return to passage support.'),
        mc('q2', 'A useful review habit is to classify misses as:', ['Random bad luck only', 'Misread, trap answer, or timing', 'Always vocabulary', 'Always outside knowledge'], 1, 'Classify the cause so the next passage improves.'),
        short('q3', 'Should review focus on the passage support for the right answer?', ['yes'], 'Review the passage support, not just the letter.'),
      ]),
    ],
  },
];
